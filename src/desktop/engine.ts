import { EngineFailure, type EngineIssue } from "./engine-issue";
import { applySamplers, type Sampling } from "./samplers";
import { completionBody, transcriptWriter } from "./text-completion";
import { localDefaults } from "./desktop-policy";
import { defaults, KiB } from "../shared/limits";
import { direct, type EngineRequest, type EngineResponse } from "./loopback";
import { chat, localId, finish, model, usage, type Chat } from "../shared/protocol";
import { z } from "zod";
import { profiles } from "./profiles";
import { type Engine } from "../shared/catalog";
export type { Engine };
export const endpoint = (port: number) => "http://127.0.0.1:" + port + "/v1";
const candidate = z.object({
  id: z.string(),
  type: z.string().nullish(),
  status: z.string().nullish(),
  remote_host: z.string().nullish(),
  remote_model: z.string().nullish(),
});
const event = z.object({
  error: z.nullish(z.never()),
  usage: usage.strip().nullish(),
  choices: z
    .array(
      z.object({
        index: z.literal(0).optional(),
        text: z.string().nullish(),
        delta: z
          .object({
            content: z.string().nullish(),
            tool_calls: z.tuple([]).nullish(),
            function_call: z.nullish(z.never()),
          })
          .nullish(),
        finish_reason: finish.nullish(),
      }),
    )
    .max(1),
});
async function* batches(
  response: EngineResponse,
  maxKiB = defaults.responseKiB,
  fail?: (reason: EngineIssue["reason"]) => never,
) {
  if (response.status !== 200 || !response.body)
    throw Error("Engine unavailable");
  let buffer = "",
    size = 0;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  for await (const chunk of response.body) {
    if ((size += chunk.length) > maxKiB * KiB) {
      if (fail) fail("response_size");
      throw Error("Response too large");
    }
    const parts = decoder.decode(chunk, { stream: true }).split("\n");
    if (parts.length === 1) {
      buffer += parts[0];
      continue;
    }
    parts[0] = buffer + parts[0];
    buffer = parts.pop()!;

    yield parts;
  }
  yield [buffer + decoder.decode()];
}
export function adapters(
  request: EngineRequest = direct,
  policy = localDefaults,
) {
  const local = profiles();
  function call(
    engine: Engine,
    path: "/models" | "/chat/completions" | "/completions",
    init: RequestInit,
  ) {
    const { port, key } = local.lookup(engine);
    const headers = new Headers(init.headers);
    if (key) headers.set("Authorization", "Bearer " + key);
    return request(endpoint(port) + path, {
      ...init,
      headers,
      redirect: "error",
    });
  }
  async function discover(engine: Engine) {
    const start = performance.now();
    const signal = AbortSignal.timeout(policy.discoveryMs);
    try {
      const response = await call(engine, "/models", {
        signal,
      });
      if ([401, 403, 404].includes(response.status)) {
        return {
          models: [] as string[],
          state:
            response.status === 404 ? ("route" as const) : ("auth" as const),
        };
      }
      let raw = "";
      for await (const lines of batches(response, policy.discoveryKiB))
        raw += lines.join("\n") + "\n";
      const list = z
        .object({ data: z.array(candidate) })
        .parse(JSON.parse(raw));
      const models = [
        ...new Set(
          list.data
            .filter(
              (x) =>
                !x.remote_host &&
                !x.remote_model &&
                (!x.type ||
                  ![
                    "embedding",
                    "embeddings",
                    "decision",
                    "rerank",
                    "image",
                  ].includes(x.type.toLowerCase())),
            )
            .map((x) => engine + "/" + x.id)
            .filter(
              (x) => model.safeParse(x).success && !/[:-]cloud$/i.test(x),
            ),
        ),
      ];
      return {
        models,
        latencyMs: Math.round(performance.now() - start),
        modelStates: Object.fromEntries(
          list.data
            .filter((x) => x.status === "loaded" || x.status === "unloaded")
            .map((x) => [
              engine + "/" + x.id,
              x.status === "loaded" ? "Loaded" : "Installed",
            ]),
        ),
        state: models.length ? ("ready" as const) : ("empty" as const),
      };
    } catch (error) {
      const offline =
        error instanceof Error &&
        "code" in error &&
        ["ECONNREFUSED", "ConnectionRefused"].includes(String(error.code));
      return {
        models: [] as string[],
        state: signal.aborted
          ? ("timeout" as const)
          : offline
            ? ("offline" as const)
            : ("unavailable" as const),
      };
    }
  }
  async function generate(
    body: Chat,
    signal: AbortSignal,
    write: (text: string) => Promise<void>,
    maxKiB = defaults.responseKiB,
    mode: "chat" | "text" = "chat",
    requestKiB = defaults.requestKiB,
    sampling?: Sampling,
  ) {
    body = chat.parse(body);
    const engine = model.parse(body.model).split("/")[0] as Engine;
    const raw = mode === "text";
    const { port } = local.lookup(engine);
    const fail = (reason: EngineIssue["reason"]): never => {
      throw new EngineFailure({ mode, reason }, port);
    };
    const sampled = applySamplers(body, sampling);
    if ((sampling?.min_length ?? 0) > sampled.max_tokens) fail("limits");
    const payload = JSON.stringify({
      ...(raw ? completionBody(sampled) : sampled),
      model: localId(body.model),
      stream: true,
      stream_options: { include_usage: true },
    });
    if (Buffer.byteLength(payload) > requestKiB * KiB) fail("request_size");
    let visible = false;
    const forward = (text: string) => {
      if (text.trim()) visible = true;
      return write(text);
    };
    const output = raw ? transcriptWriter(forward, sampling?.stop) : undefined;
    const res = await call(engine, raw ? "/completions" : "/chat/completions", {
      method: "POST",
      signal,
      headers: { "content-type": "application/json" },
      body: payload,
    }).catch(() => fail("offline"));
    if (res.status !== 200) fail(res.status);
    if (!res.body) fail("incomplete");
    let reason: z.infer<typeof finish> | undefined,
      stats: z.infer<typeof usage> | undefined;
    for await (const lines of batches(res, maxKiB, fail)) {
      signal.throwIfAborted();
      let text = "",
        done = false;
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (data === "[DONE]") {
          done = true;
          break;
        }
        let parsed: unknown;
        try {
          parsed = JSON.parse(data);
        } catch {
          return fail("invalid");
        }
        const decoded = event.safeParse(parsed);
        if (!decoded.success)
          return fail(
            z.object({ error: z.object({}) }).safeParse(parsed).success
              ? "stream"
              : "invalid",
          );
        const frame = decoded.data;
        if (frame.usage) stats = frame.usage;
        const choice = frame.choices[0];
        if (!choice) continue;
        if (reason) fail("format");
        if (
          raw
            ? choice.delta != null || choice.text == null
            : choice.text != null
        )
          fail("format");
        text += raw ? choice.text! : (choice.delta?.content ?? "");
        if (choice.finish_reason) reason = choice.finish_reason;
      }
      if (text) await (output ?? forward)(text);
      if (done) break;
    }
    signal.throwIfAborted();
    if (!reason) return fail("incomplete");
    if (output) await output("", true);
    if (!visible) fail(reason === "length" ? "empty_limit" : reason === "content_filter" ? "filtered" : "empty");
    return { reason, usage: stats };
  }
  return { discover, generate, local };
}
