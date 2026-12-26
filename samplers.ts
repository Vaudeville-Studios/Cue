import { z } from "zod";
import { chat, type Chat } from "./protocol";

const range = (min: number, max: number) => z.number().min(min).max(max);
const count = (max: number, min = 0) => z.int().min(min).max(max);
const probability = range(0, 1);
const strings = z.array(z.string().min(1).max(256)).min(1);
const order = z
  .array(z.string().regex(/^[a-z][a-z0-9_-]{0,39}$/))
  .min(1)
  .max(32);
export const samplers = z
  .strictObject({
    ...chat.pick({
      temperature: true,
      top_p: true,
      presence_penalty: true,
      frequency_penalty: true,
    }).shape,
    max_tokens: count(128000, 16),
    top_k: count(500),
    min_p: probability,
    typical_p: probability,
    tfs: range(0, 2),
    top_a: probability,
    nsigma: range(0, 10),
    min_keep: count(100),
    repetition_penalty: range(0.5, 2),
    repeat_last_n: count(131072, -1),
    dry_multiplier: range(0, 5),
    dry_base: range(1, 4),
    dry_allowed_length: count(20),
    dry_penalty_range: count(2048),
    dry_sequence_breakers: strings.max(32),
    encoder_repetition_penalty: range(0.5, 2),
    no_repeat_ngram_size: count(10),
    stop: strings.max(4),
    negative_prompt: z.string().min(1).max(4096),
    num_beams: count(20, 1),
    length_penalty: range(0, 2),
    min_length: count(1000),
    early_stopping: z.boolean(),
    do_sample: z.boolean(),
    add_bos_token: z.boolean(),
    ban_eos_token: z.boolean(),
    skip_special_tokens: z.boolean(),
    max_tokens_second: count(1000),
    mirostat_mode: count(2),
    mirostat_tau: range(0, 10),
    mirostat_eta: probability,
    xtc_probability: probability,
    xtc_threshold: probability,
    eta_cutoff: range(0, 0.01),
    epsilon_cutoff: range(0, 100),
    seed: count(9999999, -1),
    dynatemp_range: range(0, 2),
    dynatemp_exponent: range(0, 5),
    smoothing_factor: range(0, 10),
    smoothing_curve: range(0, 10),
    guidance_scale: range(1, 5),
    temperature_last: z.boolean(),
    dynamic_temperature: z.boolean(),
    dynatemp_low: range(0, 5),
    dynatemp_high: range(0, 5),
    skew: range(-5, 5),
    samplers: order,
    sampler_priority: order,
    rep_pen_slope: range(0, 10),
    repetition_decay: count(8192, -1),
    penalty_alpha: range(0, 5),
    dry_penalty_last_n: count(8192),
    ignore_eos: z.boolean(),
    spaces_between_special_tokens: z.boolean(),
    speculative_ngram: z.boolean(),
    include_reasoning: z.boolean(),
    banned_tokens: z.array(count(9999999)).min(1).max(256),
    logit_bias: z
      .record(z.string().regex(/^(0|[1-9][0-9]{0,6})$/), range(-100, 100))
      .refine((x) => Object.keys(x).length > 0 && Object.keys(x).length <= 256),
    sampler_order: z
      .array(count(6))
      .length(7)
      .refine((x) => new Set(x).size === 7),
  })
  .partial();
export const profiles = z.strictObject({
  chat: samplers.optional(),
  text: samplers.optional(),
});
export type Sampling = z.infer<typeof samplers>;
export function applySamplers(body: Chat, input?: Sampling) {
  if (input === undefined) return body;
  const selected = samplers.parse(input);
  const max_tokens = Math.min(
    body.max_tokens,
    selected.max_tokens ?? body.max_tokens,
  );
  if ((selected.min_length ?? 0) > max_tokens)
    throw Error("Minimum length exceeds output limit");
  return {
    ...selected,
    model: body.model,
    messages: body.messages,
    max_tokens,
  };
}
