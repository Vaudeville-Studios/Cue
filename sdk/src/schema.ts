import { z } from "zod";
import { defaults, defaultOutput, maxTimerSeconds, KiB } from "./limits.js";
const positive = z.int().min(1);
export const budget = z.strictObject({
  seconds: positive.max(maxTimerSeconds),
  parallel: positive,
  queued: z.int().nonnegative().default(0),
  requestKiB: positive.max(Math.floor(Number.MAX_SAFE_INTEGER / KiB)),
  responseKiB: positive.max(Math.floor(Number.MAX_SAFE_INTEGER / KiB)),
  maxModels: positive,
});
export const defaultBudget = budget.default(defaults);
export const label = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[^\p{C}]+$/u);
export const computerName = label
  .max(32)
  .regex(/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._\-]{0,31}$/u)
  .refine((value) => value === value.trim());
export const outputLimit = positive;
export const pairingCode = z.string().regex(/^[A-F0-9]{12}$/);
const count = z.int().min(0);
export const finish = z.enum(["stop", "length", "content_filter"]);
export const usage = z.strictObject({
  prompt_tokens: count,
  completion_tokens: count,
  total_tokens: count,
});
export const maxModelLength = 260;
export const chat = z.strictObject({
  model: z.string().min(1).max(maxModelLength),
  stream: z.boolean().default(false),
  stream_options: z.strictObject({ include_usage: z.boolean() }).optional(),
  messages: z
    .array(
      z.strictObject({
        role: z.enum(["user", "assistant", "system"]),
        content: z.string(),
      }),
    )
    .min(1),
  temperature: z.number().min(0).max(2).optional(),
  top_p: z.number().min(0).max(1).optional(),
  frequency_penalty: z.number().min(-2).max(2).optional(),
  presence_penalty: z.number().min(-2).max(2).optional(),
  max_tokens: outputLimit.default(defaultOutput),
});
export type Chat = z.infer<typeof chat>;
export function origin(raw: string, dev = false) {
  const url = new URL(raw);
  if (
    !dev &&
    (!url.hostname.includes(".") ||
      url.hostname.endsWith(".") ||
      /\.(localhost|local|internal|lan|home\.arpa)$/i.test(url.hostname) ||
      !/[a-z]$/i.test(url.hostname))
  )
    throw Error("A public HTTPS hostname is required");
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
