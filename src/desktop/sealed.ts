import { profiles } from "./samplers";
import {
  CompactEncrypt,
  compactDecrypt,
  exportPKCS8,
  exportSPKI,
  generateKeyPair,
  importPKCS8,
} from "jose";
import { z } from "zod";
import { chat, key, type Chat } from "../shared/protocol";
const agreement = "ECDH-ES",
  enc = "A256GCM";
export async function deviceKeys() {
  const keys = await generateKeyPair(agreement, {
    crv: "P-256",
    extractable: true,
  });
  return {
    privateKey: await exportPKCS8(keys.privateKey),
    publicKey: await exportSPKI(keys.publicKey),
  };
}
export { comparison } from "../../sdk/src/signing";
const payload = z.strictObject({
  messages: chat.shape.messages,
  reply: key,
  profiles: profiles.optional(),
});
export async function openJob(body: Chat, privateKey: string | undefined) {
  const first = body.messages[0].content;
  if (!first.startsWith("cue-jwe:")) return;
  if (!privateKey || body.messages.length !== 1)
    throw Error("Missing encryption key");
  const { plaintext } = await compactDecrypt(
    first.slice("cue-jwe:".length),
    await importPKCS8(privateKey, agreement),
    {
      keyManagementAlgorithms: [agreement],
      contentEncryptionAlgorithms: [enc],
    },
  );
  const {
    messages,
    reply,
    profiles: sampling,
  } = payload.parse(
    JSON.parse(new TextDecoder("utf8", { fatal: true }).decode(plaintext)),
  );
  const responseKey = Buffer.from(reply, "hex");
  let sequence = 0;
  return {
    body: { ...body, messages },
    sampling,
    seal: (frame: object) =>
      new CompactEncrypt(
        Buffer.from(JSON.stringify({ sequence: sequence++, ...frame })),
      )
        .setProtectedHeader({ alg: "dir", enc })
        .encrypt(responseKey),
  };
}
