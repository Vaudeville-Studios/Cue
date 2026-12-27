import { rm } from "node:fs/promises";
import { cpSync, mkdtempSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { brand } from "../src/shared/brand";

const mac = process.platform === "darwin",
  win = process.platform === "win32";
const name = brand.name.replaceAll(" ", "") + "-dev" + (mac ? ".app" : "");
const dir = mkdtempSync(join(tmpdir(), "cue-window-"));
try {
  const root = join(dir, name);
  cpSync(
    join(
      "build",
      "dev-" + (mac ? "macos" : win ? "win" : "linux") + "-" + process.arch,
      name,
    ),
    root,
    { recursive: true },
  );
  const base = mac ? join(root, "Contents") : root;
  const resources = join(base, "Resources");
  const version = join(resources, "version.json");
  await Bun.write(
    version,
    JSON.stringify({
      ...(await Bun.file(version).json()),
      identifier: "com.rolecallstudios.cuetest." + crypto.randomUUID(),
    }),
  );
  const bundle = await Bun.build({
    entrypoints: ["tests/native-window.ts"],
    target: "bun",
    throw: true,
  });
  const entry = join(resources, "app", "bun", "index.js");
  if (!existsSync(entry)) throw Error("Missing native entry");
  await Bun.write(entry, bundle.outputs[0]);
  const launcher = join(
    base,
    mac ? "MacOS" : "bin",
    win ? "launcher.exe" : "launcher",
  );
  const child = Bun.spawn([launcher], {
    cwd: dirname(launcher),
    windowsHide: true,
    stdout: "pipe",
    stderr: "inherit",
    timeout: 25000,
    env: {
      ...Object.fromEntries(
        [
          "SystemRoot",
          "PATH",
          "DISPLAY",
          "XAUTHORITY",
          "XDG_RUNTIME_DIR",
          "DBUS_SESSION_BUS_ADDRESS",
          "LANG",
          "TMPDIR",
          "TEMP",
          "TMP",
        ].map((k) => [k, process.env[k]]),
      ),
      HOME: dir,
      USERPROFILE: dir,
      APPDATA: dir,
      LOCALAPPDATA: dir,
      WEBVIEW2_USER_DATA_FOLDER: join(dir, "webview"),
    },
  });
  const log = await child.stdout.text();
  if (
    (await child.exited) !== 0 ||
    !log.includes("Cue native control scan received")
  )
    throw Error("Native control window did not authenticate");
  console.log("Native control page passed");
} finally {
  await Bun.sleep(1000);
  await rm(dir, {
    recursive: true,
    force: true,
    maxRetries: 8,
    retryDelay: 250,
  });
}
