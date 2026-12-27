import { workerDigest } from "../src/desktop/worker-integrity";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { workerName } from "../src/desktop/worker-name";
import { isolatedDecoder } from "../src/desktop/decoder-process";
import { checkWorker } from "../src/desktop/check-worker";

const packages = [
  ...new Bun.Glob("artifacts/stable-*-Cue*.tar.zst").scanSync("."),
];
if (packages.length !== 1) throw Error("Expected one desktop archive");
const bundle = Bun.file(packages[0]);
const dir = mkdtempSync(join(tmpdir(), "cue-package-"));
try {
  const tar = join(dir, "package.tar");
  await Bun.write(tar, Bun.zstdDecompressSync(await bundle.arrayBuffer()));
  if (
    !Bun.spawnSync(["tar", "-xf", tar, "-C", dir], { stderr: "inherit" })
      .success
  )
    throw Error("Cannot unpack desktop");
  const root = process.platform === "darwin" ? "Cue.app/Contents" : "Cue";
  await checkWorker(
    isolatedDecoder(
      join(dir, root, "Resources/app", workerName),
      await workerDigest(join("dist", workerName)),
    ),
  );
} finally {
  rmSync(dir, { recursive: true, force: true, maxRetries: 4 });
}
