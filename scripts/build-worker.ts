import { mkdirSync } from "node:fs";
import { join } from "node:path";

export const nativeTarget =
  (process.platform === "win32" ? "windows" : process.platform) +
  "-" +
  process.arch;
import { workerName } from "../src/desktop/worker-name";

export function compileWorker(
  output: string,
  target = nativeTarget,
  entry = "src/desktop/decoder-worker.ts",
) {
  function run(cmd: string[]) {
    const child = Bun.spawnSync(cmd, { stdout: "inherit", stderr: "inherit" });
    if (!child.success) throw Error("Could not build the isolated Cue worker");
  }
  if (target.startsWith("darwin-") && process.platform !== "darwin")
    throw Error(
      "Build macOS targets on macOS to apply App Sandbox entitlements",
    );
  run([
    process.execPath,
    "build",
    entry,
    "--compile",
    "--target=bun-" + target,
    "--no-compile-autoload-dotenv",
    "--no-compile-autoload-bunfig",
    "--outfile",
    output,
  ]);
  if (target.startsWith("darwin-")) {
    run([
      "/usr/bin/codesign",
      "--force",
      "--sign",
      "-",
      "--identifier",
      "com.rolecallstudios.cue.worker",
      "--entitlements",
      "scripts/worker.entitlements",
      output,
    ]);
    run(["/usr/bin/codesign", "--verify", "--strict", output]);
  }
}
export function buildWorker() {
  mkdirSync("dist", { recursive: true });
  compileWorker(join("dist", workerName));
}
