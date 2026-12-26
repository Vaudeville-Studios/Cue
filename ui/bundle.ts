import { readFileSync } from "node:fs";
export function displayFont() {
  return readFileSync(
    import.meta.dir + "/../branding/fonts/Display.ttf",
  ).toString("base64");
}
// Run the browser build outside Bun's active macro bundler.
export function bundle() {
  const result = Bun.spawnSync([
    process.execPath,
    "build",
    import.meta.dir + "/client.ts",
    "--target=browser",
  ]);
  if (!result.success) throw Error(result.stderr.toString());
  return result.stdout.toString();
}
