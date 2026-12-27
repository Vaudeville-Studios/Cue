import { lstatSync } from "node:fs";
export async function workerDigest(path: string, signal?: AbortSignal) {
  const entry = lstatSync(path);
  if (entry.size > 256 * 1024 * 1024 || !entry.isFile() || entry.nlink !== 1)
    throw Error("Unsafe worker file");
  const digest = new Bun.CryptoHasher("sha256");
  let left = entry.size;
  for await (const chunk of Bun.file(path).stream()) {
    signal?.throwIfAborted();
    if ((left -= chunk.byteLength) < 0) throw Error("Worker size changed");
    digest.update(chunk);
  }
  if (left) throw Error("Worker incomplete");
  return digest.digest("hex");
}
