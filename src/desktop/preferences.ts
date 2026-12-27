// Preferences are local hints for one pairing. They never authorize inference.
import {
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  lstatSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { CompactEncrypt, compactDecrypt } from "jose";
import type { Vault } from "./profiles";
import { hash, secret, type saved } from "../shared/protocol";
import { KiB } from "../shared/limits";
import { localDefaults } from "./desktop-policy";
import { selection } from "./controls";

const stored = selection.extend({
  version: z.literal(1),
  engineStartup: z.boolean().optional(),
}).transform(({engineStartup: _legacy, ...choice}) => choice);
export function preferences(
  directory: string,
  pair: z.infer<typeof saved>,
  vault: Vault,
  controlKiB = localDefaults.controlKiB,
) {
  const path = join(
    directory,
    hash("cue-preferences/v1/" + (pair.deviceId ?? pair.token)) + ".json",
  );
  return {
    async read() {
      try {
        if (!pair.preferenceKey) return;
        const file = lstatSync(path);
        if (!file.isFile() || file.size > controlKiB * KiB) return;
        const opened = await compactDecrypt(
          readFileSync(path, "utf8"),
          Buffer.from(pair.preferenceKey, "hex"),
          {
            keyManagementAlgorithms: ["dir"],
            contentEncryptionAlgorithms: ["A256GCM"],
          },
        );
        return stored.parse(
          JSON.parse(new TextDecoder().decode(opened.plaintext)),
        );
      } catch {
        return undefined;
      }
    },
    async write(choice: z.infer<typeof selection>) {
      const tmp = path + "." + secret() + ".tmp";
      mkdirSync(directory, { recursive: true, mode: 0o700 });
      try {
        const raw = JSON.stringify(
          stored.parse({ ...choice, version: 1 }),
        );
        const preferenceKey = secret();
        const data = await new CompactEncrypt(Buffer.from(raw))
          .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
          .encrypt(Buffer.from(preferenceKey, "hex"));
        if (Buffer.byteLength(data) > controlKiB * KiB)
          throw Error("Preferences exceed control size");
        writeFileSync(tmp, data, { mode: 0o600, flag: "wx" });
        renameSync(tmp, path);
        await vault.store(JSON.stringify({ ...pair, preferenceKey }));
        pair.preferenceKey = preferenceKey;
      } finally {
        rmSync(tmp, { force: true });
      }
    },
    async clear() {
      if (pair.preferenceKey) {
        await vault.store(
          JSON.stringify({ ...pair, preferenceKey: undefined }),
        );
        delete pair.preferenceKey;
      }
      rmSync(path, { force: true });
    },
  };
}
