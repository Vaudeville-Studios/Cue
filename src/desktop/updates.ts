import { createHash } from "node:crypto";
import { mkdtemp, open, rename, rm, rmdir } from "node:fs/promises";
import { dataDirectory } from "./host-files";
import {releaseFile} from "./management";
import { join } from "node:path";
import { compactVerify, importSPKI } from "jose";
import { z } from "zod";
import { brand } from "../shared/brand";
import { KiB } from "../shared/limits";
import type { localDefaults } from "./desktop-policy";
import { version } from "../../package.json";

declare const UPDATE_SOURCE: { repo: string; key: string } | null;
export const source = typeof UPDATE_SOURCE === "undefined" ? null : UPDATE_SOURCE;
export const repository = z.string().regex(/^[A-Za-z0-9-]+\/[A-Za-z0-9][A-Za-z0-9._-]*$/);
export const release = z.strictObject({
  repo: repository,
  artifact: z.string(),
  version: z.string().regex(/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
});
export function artifact(kind: "terminal" | "desktop", platform = process.platform, arch = process.arch) {
  return [brand.identifier, kind, platform, arch].join("-");
}

export async function download(
  trusted: NonNullable<typeof source>,
  name: string,
  policy: typeof localDefaults,
  stop: AbortSignal,
  directory:string,
  get: typeof releaseFile = releaseFile,
) {
  const signal = AbortSignal.any([stop, AbortSignal.timeout(policy.updateMs)]);
  const base = "https://github.com/" + trusted.repo + "/releases/";
  async function read(path: string, limit: number, consume: (bytes: Uint8Array) => Promise<void>) {
    const options = { signal };
    let response = await get(base + path, options);
    // GitHub resolves latest to a tag, then redirects to a signed asset URL.
    for (let hop = 0; hop < 2 && [302, 307].includes(response.status); hop++) {
      await response.body?.cancel();
      const location=response.headers.get("location");
      if(!location)throw Error();
      const next = new URL(location, response.url || base);
      if (next.username || next.password ||
        !(next.origin === "https://release-assets.githubusercontent.com" ||
          (hop === 0 && next.href.startsWith(base + "download/")))) throw Error();
      response = await get(next.href, options);
    }
    if (response.status !== 200 || !response.body) {
      await response.body?.cancel();
      throw Error();
    }
    for await (const chunk of response.body) {
      limit -= chunk.length;
      if (limit < 0) throw Error();
      await consume(chunk);
    }
  }
  const chunks: Uint8Array[] = [];
  await read("latest/download/" + name + ".jws", policy.controlKiB * KiB, async bytes => { chunks.push(bytes); });
  const { payload } = await compactVerify(Buffer.concat(chunks), await importSPKI(trusted.key, "EdDSA"), { algorithms: ["EdDSA"] });
  const info = release.parse(JSON.parse(Buffer.from(payload).toString()));
  if (info.repo !== trusted.repo || info.artifact !== name) throw Error();
  if (Bun.semver.order(info.version, version) <= 0) return "No newer verified release found.";
  const file = name + "-v" + info.version + ".zip";
  dataDirectory(directory,true);
  const folder = await mkdtemp(join(directory, brand.identifier + "-"));
  const partial = join(folder, ".part");
  const final = join(folder, file);
  try {
    const hash = createHash("sha256");
    const handle = await open(partial, "wx", 0o600);
    try {
      await read("download/v" + info.version + "/" + file, policy.updateMiB * KiB * KiB, async bytes => {
        hash.update(bytes);
        await handle.writeFile(bytes);
      });
    } finally {
      await handle.close();
    }
    signal.throwIfAborted();
    if (hash.digest("hex") !== info.sha256) throw Error();
    await rename(partial, final);
    return "Verified download ready. Install manually from " + final;
  } catch (error) {
    await rm(partial, { force: true });
    await rmdir(folder).catch(() => {});
    throw error;
  }
}
