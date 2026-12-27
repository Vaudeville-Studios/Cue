// Test-only executable. It uses the same startup policy as the shipped worker.
import { readFileSync, writeFileSync } from "node:fs";
import { confineDecoder } from "../src/desktop/decoder-policy";
import { launchContainer } from "../src/desktop/windows-container";
import { packets } from "../src/desktop/decoder-wire";
import { dlopen } from "bun:ffi";
import { z } from "zod";

if (process.argv[4] === "child") process.exit(0);
if (process.platform === "win32" && process.argv[2] !== "--contained")
  launchContainer(process.argv[2], "probe");
const input = Bun.stdin.stream();
const output = Bun.stdout.writer();
const probe = z.strictObject({
  file: z.string(),
  port: z.int().min(1).max(65535),
});
const socket =
  process.platform === "linux"
    ? dlopen("libc.so.6", {
        socket: { args: ["i32", "i32", "i32"], returns: "i32" },
      }).symbols.socket
    : undefined;
confineDecoder();
output.write('"ready"\n');
await output.flush();
for await (const next of packets(input)) {
  const { file, port } = probe.parse(next);
  let read = false,
    wrote = false,
    spawned = false,
    connected = false;
  try {
    readFileSync(file);
    read = true;
  } catch {}
  try {
    writeFileSync(file + ".new", "test", { flag: "wx" });
    wrote = true;
  } catch {}
  try {
    const cmd =
      process.platform === "win32"
        ? [process.execPath, "--contained", "probe", "child"]
        : ["/usr/bin/true"];
    const result = Bun.spawnSync(cmd, {
      stdin: "ignore",
      stdout: "ignore",
      stderr: "ignore",
      timeout: 800,
    });
    spawned = result.pid > 0;
  } catch {}
  if (socket) connected = socket(2, 1, 0) >= 0;
  else
    try {
      await fetch("http://127.0.0.1:" + port + "/", {
        signal: AbortSignal.timeout(900),
      });
      connected = true;
    } catch {}
  output.write(JSON.stringify({ read, wrote, spawned, connected }) + "\n");
  await output.flush();
  process.exit(0);
}
