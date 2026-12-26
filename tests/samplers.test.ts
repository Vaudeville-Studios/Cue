import { samplers } from "../src/desktop/samplers";
import { test, expect } from "bun:test";
import { chat } from "../src/shared/protocol";
import { configureTestEngines } from "./test-engines";
import { adapters } from "../src/desktop/engine";
const job = chat.parse({
  model: "ollama/story",
  temperature: 1,
  top_p: 1,
  max_tokens: 128,
  messages: [{ role: "user", content: "Begin" }],
});
test("only explicit samplers and capped lengths reach a text engine", async () => {
  const engine = await configureTestEngines(
    adapters(async (_url, init) => {
      const body = JSON.parse(String(init.body));
      expect(body).toMatchObject({
        min_p: 0.05,
        top_k: 0,
        do_sample: false,
        max_tokens: 128,
      });
      expect(body.temperature).toBeUndefined();
      expect(body.top_p).toBeUndefined();
      return new Response(
        'data: {"choices":[{"text":"hi","finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
      );
    }),
  );
  await engine.generate(
    job,
    new AbortController().signal,
    async () => {},
    64,
    "text",
    512,
    { min_p: 0.05, top_k: 0, do_sample: false, max_tokens: 256 },
  );
});

test("unknown parameters and invalid ranges fail before any engine call", async () => {
  const engine = await configureTestEngines(
    adapters(async () => {
      throw Error("unexpected dispatch");
    }),
  );

  for (const input of [
    { url: "invalid" },
    { model: "other" },
    { top_k: 501 },
    { min_p: 1.01 },
    { samplers: ["a b"] },
    { stream: false },
    { num_beams: 0 },
  ]) {
    expect(samplers.safeParse(input).success).toBe(false);
  }
  await expect(
    engine.generate(
      job,
      new AbortController().signal,
      async () => {},
      64,
      "text",
      512,
      { min_length: 129 },
    ),
  ).rejects.toThrow("Minimum length");
});

test("accepts upper bounds for XTC and smoothing, validates bias and ordering", () => {
  expect(
    samplers.safeParse({
      xtc_threshold: 1,
      smoothing_curve: 10,
      logit_bias: { "123": -5 },
      sampler_order: [6, 0, 1, 3, 4, 2, 5],
    }).success,
  ).toBe(true);
  for (const input of [
    { logit_bias: { word: 1 } },
    { logit_bias: { "42": 101 } },
    { sampler_order: [1, 1, 1, 1, 1, 1, 1] },
  ])
    expect(samplers.safeParse(input).success).toBe(false);
});
