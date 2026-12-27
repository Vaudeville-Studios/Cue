import { workerDigest } from "../src/desktop/worker-integrity";
import { workerFiles } from "../src/desktop/worker-name";
import { join } from "node:path";
import { compileWorker, nativeTarget } from "./build-worker";
import { trust } from "./build-trust";
import { mkdirSync, readFileSync } from "node:fs";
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
const paths = workerFiles(target.split("-")[0]);
const folder = join("dist", "terminal-" + target);
compileWorker(join(folder, paths[0]), target);
await Bun.Archive.write(
  helper,
  Object.fromEntries(
    paths.map((file) => [file, readFileSync(join(folder, file))]),
  ),
  { compress: "gzip" },
);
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
    ...Object.entries({
      ...trust(),
      WORKER_SHA256: JSON.stringify(await workerDigest(join(folder, paths[0]))),
    }).flatMap(([key, value]) => ["--define", key + "=" + value]),
  ],
  { stdout: "inherit", stderr: "inherit" },
);
if (!result.success) process.exit(1);
console.log(filename);
