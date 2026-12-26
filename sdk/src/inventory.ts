import {
  createPrivateKey,
  createPublicKey,
  diffieHellman,
  hkdfSync,
  type KeyObject,
} from "node:crypto";
import { compactDecrypt } from "jose";
import { computerName } from "./schema.js";
import { z } from "zod";

export function inventoryKeys(
  privateKey: KeyObject,
  publicKey: KeyObject,
  id: string,
) {
  const shared = diffieHellman({ privateKey, publicKey });
  return (purpose: "routes" | "labels") =>
    new Uint8Array(hkdfSync("sha256", shared, id, "cue-v1/" + purpose, 32));
}

export async function openInventory(
  id: string,
  labels: string,
  privateKey: string,
  verifiedDevicePublicKey: string,
) {
  const key = inventoryKeys(
    createPrivateKey({
      key: Buffer.from(privateKey, "base64"),
      format: "der",
      type: "pkcs8",
    }),
    createPublicKey(verifiedDevicePublicKey),
    z.uuid().parse(id),
  );
  const { plaintext } = await compactDecrypt(labels, key("labels"), {
    keyManagementAlgorithms: ["dir"],
    contentEncryptionAlgorithms: ["A256GCM"],
  });
  const models = z.record(
    z.string().regex(/^private\/[a-f0-9]{64}$/),
    z
      .string()
      .min(1)
      .max(260)
      .regex(/^[\w.:/@+-]+$/),
  );
  return z
    .union([
      z
        .strictObject({
          nickname: computerName.optional(),
          models: models,
          textRoutes: z.array(models.keyType).optional(),
        })
        .refine(
          ({ models, textRoutes }) =>
            !textRoutes ||
            (new Set(textRoutes).size === textRoutes.length &&
              textRoutes.every((id) => Object.hasOwn(models, id))),
        ),
      models.transform((models) => ({
        models,
        nickname: undefined,
        textRoutes: undefined,
      })),
    ])
    .parse(JSON.parse(Buffer.from(plaintext).toString("utf8")));
}

export async function openLabels(...args: Parameters<typeof openInventory>) {
  return (await openInventory(...args)).models;
}
