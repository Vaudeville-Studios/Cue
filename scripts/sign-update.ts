import { createHash } from "node:crypto";
import { CompactSign, importPKCS8 } from "jose";
import { release } from "../src/desktop/updates";
import { writeFile } from "node:fs/promises";

const [repo, artifact, version] = process.argv.slice(2);
if (!/^[a-z0-9.-]+-(terminal|desktop)-(linux|darwin|win32)-(arm64|x64)$/.test(artifact)) throw Error("Invalid artifact");
const info = release.parse({ repo, artifact, version, sha256: "0".repeat(64) });
const hash = createHash("sha256");
for await (const bytes of Bun.file(artifact + "-v" + info.version + ".zip").stream()) hash.update(bytes);
info.sha256 = hash.digest("hex");
const key = await importPKCS8((await Bun.stdin.text()).trim(), "EdDSA");
const jws = await new CompactSign(Buffer.from(JSON.stringify(info)))
  .setProtectedHeader({ alg: "EdDSA" }).sign(key);
await writeFile(artifact + ".jws", jws, { flag: "wx" });
