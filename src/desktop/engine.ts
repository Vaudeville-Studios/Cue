import type { isolatedDecoder } from "./decoder-process";
import { fifo } from "./fifo";
import type { StartDecoder } from "./decoder";
import { EngineFailure, type EngineIssue } from "./engine-issue";
import { applySamplers, type Sampling } from "./samplers";
import { stops } from "./text-completion";
import { localDefaults } from "./desktop-policy";
import { defaults, KiB } from "../shared/limits";
import {
  endpoint,
  routes,
  direct,
  type EngineRequest,
  type EngineResponse,
} from "./loopback";
import {
  chat,
  localId,
  finish,
  model,
  usage,
  type Chat,
} from "../shared/protocol";
import { z } from "zod";
import { profiles } from "./profiles";
import { type Engine } from "../shared/catalog";
export type { Engine };

async function* batches(
  response: EngineResponse,
  maxKiB = defaults.responseKiB,
  fail?: (reason: EngineIssue["reason"]) => never,
) {
  if (response.status !== 200 || !response.body)
    throw Error("Engine unavailable");
  let size = 0;
  for await (const chunk of response.body) {
    if ((size += chunk.length) > maxKiB * KiB) {
      if (fail) fail("response_size");
      throw Error("Response too large");
    }
    yield chunk;
  }
}
export function adapters(
  request: EngineRequest = direct,
  policy = localDefaults,
  startDecoder: StartDecoder &
    Pick<ReturnType<typeof isolatedDecoder>, "relay" | "device">,
) {
  const local = profiles();
  function call(engine: Engine, path: keyof typeof routes, init: RequestInit) {
    const { port, key } = local.lookup(engine);
    const headers = new Headers(init.headers);
    if (key) headers.set("Authorization", "Bearer " + key);
    return request(endpoint(port) + path, {
      ...init,
      method: routes[path],
      headers,
      redirect: "error",
    });
  }
  const queue = fifo();
  async function discover(engine: Engine, stop = new AbortController().signal) {
    let release;
    try {
      release = await queue.acquire(stop, 2);
      stop.throwIfAborted();
      return await inspect(engine, stop);
    } catch (error) {
      if (!stop.aborted) throw error;
      return { models: [] as string[], state: "timeout" as const };
    } finally {
      release?.();
    }
  }
  async function inspect(engine: Engine, stop: AbortSignal) {
    const start = performance.now();
    const signal = AbortSignal.any([
      stop,
      AbortSignal.timeout(policy.discoveryMs),
    ]);
    let receiving = true;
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
      const raw: Uint8Array[] = [];
      for await (const chunk of batches(response, policy.discoveryKiB))
        raw.push(chunk);
      signal.throwIfAborted();
      receiving = false;
      const latencyMs = Math.round(performance.now() - start);
      const parser = await startDecoder(false, stop).catch(() => null);
      stop.throwIfAborted();
      if (!parser)
        return { models: [] as string[], state: "isolation" as const };
      let list;
      try {
        list = await parser.discover(Buffer.concat(raw));
        stop.throwIfAborted();
      } finally {
        await parser.close();
      }
      const models = [
        ...new Set(
          list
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
        latencyMs,
        modelStates: Object.fromEntries(
          list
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
        state:
          stop.aborted || (receiving && signal.aborted)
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
    const profile = local.lookup(engine);
    const { port } = profile;
    const fail = (reason: EngineIssue["reason"]): never => {
      throw new EngineFailure({ mode, reason }, port);
    };
    const sampled = applySamplers(body, sampling);
    if ((sampling?.min_length ?? 0) > sampled.max_tokens) fail("limits");
    const { messages, ...params } = sampled;
    let visible = false;
    const forward = (text: string) => {
      if (text.trim()) visible = true;
      return write(text);
    };
    const parser = await startDecoder(raw, signal).catch(() => fail("decoder"));
    try {
      signal.throwIfAborted();
      const content = await parser
        .prepare(messages, sampling?.stop)
        .catch(() => fail("decoder"));
      signal.throwIfAborted();
      const payload = JSON.stringify({
        ...params,
        ...content,
        ...(raw ? { stop: sampling?.stop ?? stops } : {}),
        model: localId(body.model),
        stream: true,
        stream_options: { include_usage: true },
      });
      if (Buffer.byteLength(payload) > requestKiB * KiB)
        return fail("request_size");
      if (local.lookup(engine) !== profile) fail("offline");
      const res = await call(
        engine,
        raw ? "/completions" : "/chat/completions",
        {
          signal,
          headers: { "content-type": "application/json" },
          body: payload,
        },
      ).catch(() => fail("offline"));
      if (res.status !== 200) fail(res.status);
      if (!res.body) fail("incomplete");
      const end: {
        reason?: z.infer<typeof finish>;
        usage?: z.infer<typeof usage>;
      } = {};
      async function consume(chunk: Uint8Array | null) {
        signal.throwIfAborted();
        const frame = await parser.decode(chunk).catch(() => fail("decoder"));
        signal.throwIfAborted();
        if ("error" in frame) return fail(frame.error);
        end.reason = frame.reason;
        end.usage = frame.stats;
        if (frame.text) await forward(frame.text);
        return frame.done;
      }
      let done = false;
      for await (const chunk of batches(res, maxKiB, fail)) {
        done = await consume(chunk);
        if (done) break;
      }
      if (!done) await consume(null);
      signal.throwIfAborted();
      if (!end.reason) return fail("incomplete");
      if (!visible)
        fail(
          end.reason === "length"
            ? "empty_limit"
            : end.reason === "content_filter"
              ? "filtered"
              : "empty",
        );
      return { reason: end.reason, usage: end.usage };
    } finally {
      await parser.close();
    }
  }
  return {
    discover,
    generate,
    local,
    device: startDecoder.device,
    relay: startDecoder.relay,
  };
}
