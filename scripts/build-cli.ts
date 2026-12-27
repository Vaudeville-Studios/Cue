import { compileWorker, nativeTarget } from "./build-worker";
import { trust } from "./build-trust";
import { mkdirSync } from "node:fs";
import { brand } from "../src/shared/brand";
import { z } from "zod";
const target = z
  .string()
  .regex(/^(linux|darwin|windows)-(arm64|x64)$/)
  .parse(process.argv[2] ?? nativeTarget);
const filename =
  "artifacts/" +
  brand.name +
  "-" +
  target +
  (target.startsWith("windows-") ? ".exe" : "");
mkdirSync("artifacts", { recursive: true });
mkdirSync("dist", { recursive: true });
const helper = "dist/terminal.cue-worker";
compileWorker(target.startsWith("windows-") ? helper + ".exe" : helper, target);
if (target.startsWith("windows-")) {
  const { copyFileSync } = await import("node:fs");
  copyFileSync(helper + ".exe", helper);
}
const result = Bun.spawnSync(
  [
    process.execPath,
    "build",
    "src/cli/cli.ts",
    "--compile",
    "--target=bun-" + target,
    "--no-compile-autoload-dotenv",
    "--no-compile-autoload-bunfig",
    "--outfile",
    filename,
    ...Object.entries(trust()).flatMap(([key, value]) => [
      "--define",
      key + "=" + value,
    ]),
  ],
  { stdout: "inherit", stderr: "inherit" },
);
if (!result.success) process.exit(1);
console.log(filename);
