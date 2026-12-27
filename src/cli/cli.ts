import { IsolationUnavailable } from "../desktop/service";
import { databasePath, UnsafeStorage } from "../desktop/host-files";
import { checkWorker } from "../desktop/check-worker";
import embeddedWorker from "../../dist/terminal.cue-worker" with { type: "file" };
import { isolatedDecoder } from "../desktop/decoder-process";
import { workerName, workerFiles } from "../desktop/worker-name";
import { terminalInput } from "./terminal-input";
import { join, dirname } from "node:path";
import { homedir, tmpdir } from "node:os";
import {
  writeFileSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
} from "node:fs";
import { Database } from "bun:sqlite";
import { brand } from "../shared/brand";
import { cueService } from "../desktop/service";
import { vaults } from "../desktop/vault";
import { adapters } from "../desktop/engine";
import { readDesktopPolicy } from "../desktop/desktop-policy";
import { terminal, help } from "./terminal";
import type { Vault } from "../desktop/profiles";
import { KiB } from "../shared/limits";

declare const INVENTORY_PUBLIC: string;
declare const GENERATION_PUBLIC: string;
declare const RELAY_ORIGIN: string;
declare const PAIRING_ORIGIN: string;

function memory(): Vault {
  let value: string | null = null;
  return {
    load: async () => value,
    store: async (v) => {
      value = v;
    },
  };
}
async function run() {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === "--help") {
    console.log(
      brand.name + " [--remember]  /  interactive terminal only\n" + help,
    );
    return;
  }
  const check = args.length === 1 && args[0] === "--check-isolation";
  if (!check) {
    await interactive(args);
    return;
  }
  try {
    await withWorker(checkWorker);
  } catch {
    console.error(
      "Isolated worker unavailable. Check the package and OS requirements. Linux requires libseccomp2.",
    );
    process.exitCode = 1;
  }
}
async function withWorker(
  action: (start: ReturnType<typeof isolatedDecoder>) => Promise<void>,
) {
  const dir = mkdtempSync(join(tmpdir(), "cue-worker-"));
  try {
    const executable = join(dir, workerName);
    const archive = new Bun.Archive(
      await Bun.file(embeddedWorker).arrayBuffer(),
    );
    const files = await archive.files();
    for (const name of workerFiles(process.platform)) {
      const file = files.get(name);
      if (!file) throw Error("Incomplete worker bundle");
      const dest = join(dir, name);
      mkdirSync(dirname(dest), { recursive: true, mode: 0o700 });
      writeFileSync(dest, new Uint8Array(await file.arrayBuffer()), {
        mode: name === workerName ? 0o700 : 0o600,
        flag: "wx",
      });
    }
    const workers = isolatedDecoder(executable);
    try {
      await action(workers);
    } finally {
      await workers.shutdown();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 4 });
  }
}
async function interactive(args: string[]) {
  if (args.length > 1 || (args.length && args[0] !== "--remember"))
    throw Error();
  if (
    !process.stdin.isTTY ||
    !process.stdout.isTTY ||
    process.getuid?.() === 0
  ) {
    console.error(
      "Use a private interactive terminal as a regular user. Redirected input and output are disabled.",
    );
    process.exitCode = 1;
    return;
  }
  await withWorker((start) => session(args, start));
}
async function session(
  args: string[],
  start: ReturnType<typeof isolatedDecoder>,
) {
  const remember = args[0] === "--remember";
  process.umask(0o077);
  const dir = remember
    ? join(homedir(), "." + brand.identifier + "-terminal")
    : mkdtempSync(join(tmpdir(), "cue-session-"));
  let lock: Database | undefined;
  try {
    if (remember) {
      mkdirSync(dir, { mode: 0o700, recursive: true });
      const stat = lstatSync(dir);
      if (
        !stat.isDirectory() ||
        (process.platform !== "win32" &&
          (stat.uid !== process.getuid?.() || (stat.mode & 0o077) !== 0))
      )
        throw Error();
      lock = new Database(databasePath(join(dir, "session.sqlite")));
      lock.exec("BEGIN EXCLUSIVE");
    }
    const policy = readDesktopPolicy(dir);
    const engine = adapters(undefined, policy, start);
    const store = remember
      ? vaults("terminal")
      : { engines: memory(), pair: memory() };
    await engine.local.restore(store.engines);
    const service = await cueService(RELAY_ORIGIN, store.pair, engine, {
      terminal: true,
      inventoryPin: INVENTORY_PUBLIC || undefined,
      generationKey: GENERATION_PUBLIC || undefined,
      policy,
      updateDirectory: join(homedir(), "." + brand.identifier + "-updates"),
      preferencesDir: join(dir, "choices"),
    });
    const input = terminalInput(
      policy.controlKiB * KiB,
      (text) => process.stdout.write(text),
      service.close,
    );
    const stop = input.close;
    const signals = ["SIGHUP", "SIGTERM", "SIGINT"] as const;
    for (const sig of signals) process.once(sig, stop);
    process.stdin.setRawMode(true);
    process.stdin.setEncoding("utf8");
    process.stdin
      .once("end", stop)
      .once("close", stop)
      .once("error", stop)
      .on("data", input.feed);
    process.stdout.write("\x1b[?1049h\x1b[?2004h");
    const secret = async (label: string) => {
      const text = await input.read(label + " (hidden) ", true);
      if (!text) throw Error("Cancelled");
      return text;
    };
    const command = terminal(service, secret);
    try {
      console.log(brand.name + " / " + RELAY_ORIGIN);
      console.log(
        remember
          ? "System vault enabled. Restarts stay paused."
          : "Temporary session. Revoke before quitting to remove the platform entry.",
      );
      console.log(
        "Use a private terminal. Detaching keeps sharing active. Ctrl+C stops it. Type help for commands.",
      );
      console.log(await command("status"));
      console.log(await command("scan"));
      while (true) {
        const line = await input.read("> ");
        if (line === null || line.trim() === "quit") break;
        const commandLine = line.trim();
        if (!commandLine) continue;
        if (commandLine === "pair" && PAIRING_ORIGIN)
          console.log(
            "Use " + PAIRING_ORIGIN + "/cue on your signed-in device.",
          );
        console.log(await command(commandLine));
      }
    } finally {
      stop();
      process.stdin.off("data", input.feed).pause();
      process.stdin.setRawMode(false);
      for (const sig of signals) process.off(sig, stop);
      process.stdout.write("\x1b[?2004l\x1b[?1049l");
    }
  } finally {
    lock?.close();
    if (!remember) rmSync(dir, { recursive: true, force: true });
  }
}
try {
  await run();
} catch (error) {
  console.error(
    error instanceof UnsafeStorage || error instanceof IsolationUnavailable
      ? error.message
      : "Could not continue. Check --help, the terminal, your private settings folder and system vault. Only one remembered session can run.",
  );
  process.exitCode = 1;
}
