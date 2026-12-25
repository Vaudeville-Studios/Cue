import { z } from "zod";
import { randomBytes, createHash } from "node:crypto";
export const secret = () => randomBytes(32).toString("hex");
export const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export const bytes = 524288;
export const duration = 120000;
export const label = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[^\p{C}]+$/u);
export const identity = z.strictObject({ account: label, platform: label });
export const key = z.string().regex(/^[a-f0-9]{64}$/);
export const model = z
  .string()
  .regex(/^(lmstudio|ollama)\/[a-zA-Z0-9_][\w.:/@+-]{0,198}$/);
const count = z.int().min(0).max(10000000);
export const usage = z.strictObject({
  prompt_tokens: count,
  completion_tokens: count,
  total_tokens: count,
});
export const chat = z.strictObject({
  model: z.string().max(260),
  stream: z.boolean().default(false),
  stream_options: z.strictObject({ include_usage: z.boolean() }).optional(),
  messages: z
    .array(
      z.strictObject({
        role: z.enum(["user", "assistant", "system"]),
        content: z.string().max(200000),
      }),
    )
    .min(1)
    .max(512),
  temperature: z.number().min(0).max(2).optional(),
  top_p: z.number().min(0).max(1).optional(),
  frequency_penalty: z.number().min(-2).max(2).optional(),
  presence_penalty: z.number().min(-2).max(2).optional(),
  max_tokens: z.int().min(1).max(8192).default(1024),
});
export type Chat = z.infer<typeof chat>;
const id = z.uuid();
export const command = z.discriminatedUnion("op", [
  z.strictObject({
    op: z.literal("hello"),
    v: z.literal(1),
    session: id,
    ...identity.shape,
  }),
  z.strictObject({
    op: z.literal("generate_text"),
    session: id,
    id,
    deadline: z.int(),
    body: chat.extend({ model }),
  }),
  z.strictObject({ op: z.enum(["cancel", "next"]), session: id, id }),
]);
export const event = z.discriminatedUnion("op", [
  z.strictObject({
    op: z.literal("inventory"),
    session: id,
    models: z.array(model).max(64),
    max_tokens: chat.shape.max_tokens,
  }),
  z.strictObject({ op: z.literal("ack"), session: id, id }),
  z.strictObject({
    op: z.literal("delta"),
    session: id,
    id,
    text: z.string().max(32768),
  }),
  z.strictObject({
    op: z.literal("done"),
    session: id,
    id,
    reason: z.enum(["stop", "length", "content_filter"]),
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
export function origin(raw: string, dev = false) {
  const url = new URL(raw);
  if (
    url.origin !== raw ||
    !(
      url.protocol === "https:" ||
      (dev && url.protocol === "http:" && url.hostname === "127.0.0.1")
    )
  )
    throw Error("Invalid gateway origin");
  return raw;
}
