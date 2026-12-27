import { version } from "../../package.json";
export const desktopVersion = version;
import { pairingMinutes } from "./limits";
import {
  computerName,
  chat,
  maxModelLength,
  finish,
  usage,
  label,
  pairingCode,
  defaultBudget,
  outputLimit,
} from "../../sdk/src/schema";
export * from "../../sdk/src/schema";
import { z } from "zod";
import { randomBytes, createHash } from "node:crypto";
export const secret = () => randomBytes(32).toString("hex");
export const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export const identity = z.strictObject({ account: label, platform: label });
export const key = z.string().regex(/^[a-f0-9]{64}$/);
import { validEngine } from "./catalog";

export const deviceRequests = {
  "/pair": z.strictObject({
    name: label,
    twoPhase: z.literal(true),
    id: z.uuid(),
    publicKey: z.string().min(1).max(1024),
  }),
  "/pending": z.undefined(),
  "/approve": identity,
  "/binding": z.undefined(),
  "/renew": z.strictObject({digest:key}),
  "/api-key": z.strictObject({digest:key.nullable()}),
  "/device": z.undefined(),
};

export const managementBytes = 4096;
export const offer = z.strictObject({
  code: pairingCode,
  platform: label,
  minutes: outputLimit.default(pairingMinutes),
});
export const accentColor = z.string().regex(/^#[a-fA-F0-9]{6}$/);
export const claim = identity.extend({
  confirmed:z.boolean(),
  accent: accentColor.optional(),
  comparison: z.string().optional(),
  account: label.nullable(),
});
export const saved = identity.extend({
  twoPhase:z.literal(true).optional(),
  nickname: computerName.optional(),
  accent: accentColor.optional(),
  token: key,
  deviceId: z.uuid().optional(),
  appCleanup: z.literal(true).optional(),
  appHash: key.optional(),
  privateKey: z.string().optional(),
  preferenceKey: key.optional(),
});
export const model = z
  .string()
  .refine((value) => validEngine(value.split("/")[0]))
  .max(maxModelLength - "00000000-0000-0000-0000-000000000000/".length)
  .regex(/^[^/]+\/[a-zA-Z0-9_][\w.:/@+-]{0,198}$/);
const route = z.union([model, z.string().regex(/^private\/[0-9a-f]{64}$/)]);
const unique = (values: string[]) => new Set(values).size === values.length;
export const localId = (id: string) => id.slice(id.indexOf("/") + 1);
export const inventory = z.array(model).refine(unique);
const id = z.uuid();
export const proof = z.union([
  z.strictObject({
    issued: z.string(),
    nonce: z.uuid(),
    signature: z.string(),
    raw: z.string(),
  }),
  z.strictObject({ app: key }),
]);
export type Proof = z.infer<typeof proof>;
export const command = z.discriminatedUnion("op", [
  z.strictObject({
    op: z.literal("hello"),
    v: z.literal(1),
    limits: defaultBudget,
    session: id,
    ...identity.shape,
  }),
  z.strictObject({
    op: z.literal("generate_text"),
    session: id,
    id,
    deadline: z.int(),
    body: chat.extend({ model: route }),
    proof: proof.optional(),
  }),
  z.strictObject({ op: z.enum(["cancel", "next"]), session: id, id }),
]);
export const event = z.discriminatedUnion("op", [
  z.strictObject({
    op: z.literal("inventory"),
    session: id,
    models: z.array(route).refine(unique),
    labels: z.string().optional(),
    limits: defaultBudget,
    max_tokens: chat.shape.max_tokens,
  }),
  z.strictObject({
    op: z.literal("ack"),
    session: id,
    id,
    queued: z.literal(true).optional(),
  }),
  z.strictObject({
    op: z.literal("delta"),
    session: id,
    id,
    text: z.string(),
  }),
  z.strictObject({
    op: z.literal("done"),
    session: id,
    id,
    reason: finish,
    usage: usage.optional(),
  }),
  z.strictObject({
    op: z.literal("error"),
    session: id,
    id,
    code: z.enum(["cancelled", "engine_failed", "unavailable", "limit"]),
  }),
]);
export type Event = z.infer<typeof event>;
export const storedPair = saved.extend({
  nextToken: saved.shape.token.optional(),
  unconfirmed: z.literal(true).optional(),
});
