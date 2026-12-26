import { expect, test } from "bun:test";
import { createHash, generateKeyPairSync } from "node:crypto";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CompactSign } from "jose";
import { localDefaults } from "../src/desktop/desktop-policy";
import { artifact, download } from "../src/desktop/updates";

test("manual updates bind repository, target, version and verified archive before saving", async () => {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const trusted = { repo: "example/test", key: publicKey.export({format:"pem", type:"spki"}).toString() };
  const name = artifact("terminal");
  const directory = await mkdtemp(join(tmpdir(), "release-"));
  const bytes = "private fixture";
  const info = {repo: trusted.repo, artifact: name, version: "1.1.0", sha256: createHash("sha256").update(bytes).digest("hex")};
  async function run(changes = {}, content = bytes, corrupt = false) {
    const signed = await new CompactSign(Buffer.from(JSON.stringify({...info,...changes})))
      .setProtectedHeader({ alg: "EdDSA" }).sign(privateKey);
    const get = Object.assign(async (url: Parameters<typeof fetch>[0]) => {
      if (String(url).endsWith(".jws")) return new Response(corrupt ? signed + "x" : signed);
      expect(String(url)).toBe("https://github.com/example/test/releases/download/v1.1.0/" + name + "-v1.1.0.zip");
      return new Response(content);
    }, { preconnect: fetch.preconnect });
    return download(trusted, name, localDefaults, new AbortController().signal, directory, get);
  }
  try {
    expect(await run({version:"0.0.0"})).toContain("No newer");
    await expect(run({repo:"example/other"})).rejects.toThrow();
    await expect(run({artifact:artifact("desktop")})).rejects.toThrow();
    await expect(run({},bytes,true)).rejects.toThrow();
    expect(await readdir(directory)).toHaveLength(0);
    await expect(run({},"damaged")).rejects.toThrow();
    expect((await readdir(directory,{recursive:true})).filter(p => p.endsWith(".part") || p.endsWith(".zip"))).toHaveLength(0);
    const result = await run();
    expect(await readFile(result.split("manually from ")[1], "utf8")).toBe(bytes);
  } finally {
    await rm(directory, {recursive:true, force:true});
  }
});
