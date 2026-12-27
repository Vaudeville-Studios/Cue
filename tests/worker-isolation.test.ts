import { packets } from "../src/desktop/decoder-wire";
import { expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { compileWorker } from "../scripts/build-worker";
import { workerProfile } from "../src/desktop/worker-profile";
import { workerName } from "../src/desktop/worker-name";

test("confined worker cannot open a private file, write outside its container, launch or connect", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cue-policy-"));
  const file = join(dir, "private.txt");
  let connections = 0;
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch: () => {
      connections++;
      return new Response("fixture");
    },
  });
  try {
    writeFileSync(file, "synthetic", { mode: 0o600 });
    const executable = join(dir, workerName);
    compileWorker(executable, undefined, "tests/worker-probe.ts");
    const profile = workerProfile();
    try {
      const child = Bun.spawn(
        [executable, ...(profile ? [profile.id] : []), "probe"],
        {
          env:
            process.platform === "win32"
              ? {
                  SystemRoot: process.env.SystemRoot,
                  LOCALAPPDATA: process.env.LOCALAPPDATA,
                }
              : {},
          stdin: "pipe",
          stdout: "pipe",
          stderr: "pipe",
          windowsHide: true,
          timeout: 7000,
        },
      );
      const reader = packets(child.stdout);
      const stderr = new Response(child.stderr).text();
      const timer = setTimeout(() => child.kill("SIGKILL"), 6500);
      try {
        const first = await reader.next();
        if (first.done) throw Error("No worker started: " + (await stderr));
        expect(first.value).toBe("ready");
        child.stdin.write(JSON.stringify({ file, port: server.port }) + "\n");
        await child.stdin.flush();
        const result = await reader.next();
        expect(result.value, await stderr).toEqual({
          read: false,
          wrote: false,
          spawned: false,
          connected: false,
        });
        expect(await child.exited).toBe(0);
      } finally {
        clearTimeout(timer);
        if (child.exitCode === null) child.kill("SIGKILL");
        await child.exited;
      }
      expect(existsSync(file + ".new")).toBe(false);
      expect(connections).toBe(0);
    } finally {
      await profile?.dispose();
    }
  } finally {
    server.stop(true);
    rmSync(dir, { recursive: true, force: true });
  }
}, 15000);
