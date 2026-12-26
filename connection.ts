import { openJob } from "./sealed";
import { fifo } from "./fifo";
import type { JobAuthorization } from "./job-authorization";
import type { Snapshot } from "./controls";
import { localDefaults } from "./desktop-policy";
import { defaults, effective, KiB, type Budget } from "./limits";
import type { z } from "zod";
import { desktopVersion, type saved, command, type Event } from "./protocol";
import { adapters } from "./engine";
export type Pair = z.infer<typeof saved>;
export function connect(
  url: string,
  pair: Pair,
  models: string[],
  limit: number,
  engine: Pick<ReturnType<typeof adapters>, "generate">,
  status: (state: string) => void,
  activity: (
    result: Snapshot["recent"][number]["result"],
    ms: number,
    stats: { engine: string; waitMs: number; tps?: number },
  ) => void,
  local: Budget = defaults,
  report?: (remote: Budget) => void,
  policy = localDefaults,
  authorization?: JobAuthorization,
  hidden?: Awaited<ReturnType<typeof import("./private-inventory").hideModels>>,
) {
  if (url.startsWith("https:") && !authorization)
    throw Error("Missing desktop verifier");
  let stopped = false,
    socket: WebSocket | undefined,
    retry = 500;
  const jobs = new Map<
    string,
    { controller: AbortController; next?: () => void }
  >();
  const cancel = () => {
    for (const job of jobs.values()) job.controller.abort();
  };
  const queue = fifo();
  const bytes = Math.max(local.requestKiB, local.responseKiB) * KiB;
  let timer: ReturnType<typeof setTimeout>;
  async function retryOpen() {
    try {
      const response = await fetch(url + "/binding", {
        headers: { Authorization: "Bearer " + pair.token },
        redirect: "error",
        signal: AbortSignal.timeout(policy.bindingMs),
      });
      const binding = await response.json();
      if (stopped) return;
      if (
        response.ok &&
        binding &&
        typeof binding === "object" &&
        "bound" in binding &&
        binding.bound === false
      ) {
        status("Revoked. Disconnect to clear");
        return;
      }
    } catch {
      /* WebSocket retry handles an unavailable gateway. */
    }
    open();
  }
  function open() {
    if (stopped) return;
    status("Connecting");
    const ws = (socket = new WebSocket(
      url.replace(/^http/, "ws") + "/connect",
      {
        headers: {
          "X-Cue-Version": desktopVersion,
          Authorization: "Bearer " + pair.token,
        },
      },
    ));
    let session = "",
      limits = local;
    const seen = new Set<string>();
    const hello = setTimeout(() => ws.close(), policy.handshakeMs);
    const send = (frame: Event) => {
      if (ws.readyState === 1 && ws.bufferedAmount < bytes)
        ws.send(JSON.stringify(frame));
      else ws.close();
    };
    ws.onclose = () => {
      clearTimeout(hello);
      cancel();
      if (!stopped) {
        status("Offline · retrying");
        timer = setTimeout(retryOpen, retry + Math.random() * 300);
        retry = Math.min(retry * 2, 30000);
      }
    };
    ws.onerror = () => ws.close();
    ws.onmessage = async ({ data }) => {
      if (stopped) return;
      try {
        if (
          typeof data !== "string" ||
          Buffer.byteLength(data) > bytes * 3 + KiB
        )
          throw Error();
        const msg = command.parse(JSON.parse(data));
        if (msg.op === "hello") {
          if (
            session ||
            msg.account !== pair.account ||
            msg.platform !== pair.platform
          )
            throw Error();
          clearTimeout(hello);
          session = msg.session;
          retry = 500;
          limits = effective(local, msg.limits);
          report?.(msg.limits);
          if (models.length > limits.maxModels) {
            status("Select fewer models to meet the relay limit");
            stopped = true;
            ws.close();
            return;
          }
          send({
            op: "inventory",
            session,
            models: hidden ? [...hidden.routes.keys()] : models,
            labels: hidden?.labels,
            limits,
            max_tokens: limit,
          });
          status("Online");
          return;
        }
        if (msg.session !== session) throw Error();
        if (msg.op !== "generate_text") {
          const target = jobs.get(msg.id);
          if (msg.op === "cancel") target?.controller.abort();
          else target?.next?.();
          return;
        }
        const { id, body, deadline } = msg;
        const resolved = hidden ? hidden.routes.get(body.model) : body.model;
        if (seen.has(id) || seen.size >= policy.sessionRequests) throw Error();
        seen.add(id);
        if (
          jobs.size >= limits.parallel + limits.queued ||
          Buffer.byteLength(JSON.stringify(body)) > limits.requestKiB * KiB ||
          !resolved ||
          !models.includes(resolved) ||
          (hidden && msg.proof && "app" in msg.proof) ||
          deadline <= Date.now() ||
          body.max_tokens > limit ||
          (authorization && !authorization.permits(pair, body, msg.proof))
        ) {
          send({ op: "error", session, id, code: "unavailable" });
          return;
        }
        const job = new AbortController();
        const entry: { controller: AbortController; next?: () => void } = {
          controller: job,
        };
        jobs.set(id, entry);
        const start = Date.now();
        const timeout = setTimeout(
          () => job.abort(),
          Math.min(limits.seconds * 1000, deadline - start),
        );
        send({
          op: "ack",
          session,
          id,
          ...(jobs.size > limits.parallel ? { queued: true as const } : {}),
        });
        status("Generating");
        let release: (() => void) | undefined;
        let started: number | undefined, tps: number | undefined;
        let result: Snapshot["recent"][number]["result"] = "Completed";
        try {
          release = await queue.acquire(job.signal, limits.parallel);
          started = Date.now();
          job.signal.throwIfAborted();
          if (started >= deadline) {
            job.abort();
            throw Error("Expired");
          }
          const sealed = await openJob(body, pair.privateKey);
          if (
            url.startsWith("https:") &&
            !sealed &&
            !(msg.proof && "app" in msg.proof)
          )
            throw Error("Encrypted request required");
          job.signal.throwIfAborted();
          const write = (text: string) =>
            new Promise<void>((resolve, reject) => {
              job.signal.throwIfAborted();
              const cancel = () => reject(Error());
              entry.next = () => {
                entry.next = undefined;
                job.signal.removeEventListener("abort", cancel);
                resolve();
              };
              job.signal.addEventListener("abort", cancel, { once: true });
              send({ op: "delta", id, session, text });
            });
          const end = await engine.generate(
            { ...(sealed?.body ?? body), model: resolved },
            job.signal,
            sealed ? async (text) => write(await sealed.seal({ text })) : write,
            limits.responseKiB,
          );
          job.signal.throwIfAborted();
          const elapsed = Date.now() - started;
          if (end.usage && elapsed > 0)
            tps = (end.usage.completion_tokens * 1000) / elapsed;
          if (sealed) await write(await sealed.seal({ end }));
          send({ op: "done", id, session, ...end });
        } catch {
          result = job.signal.aborted ? "Cancelled" : "Engine failed";
          send({
            op: "error",
            id,
            session,
            code: job.signal.aborted ? "cancelled" : "engine_failed",
          });
        } finally {
          clearTimeout(timeout);
          jobs.delete(id);
          release?.();
          activity(result, Date.now() - start, {
            engine: resolved.split("/")[0],
            waitMs: (started ?? Date.now()) - start,
            tps,
          });
          if (!jobs.size && !stopped && ws.readyState === 1) status("Online");
        }
      } catch {
        ws.close();
      }
    };
  }
  open();
  return {
    cancel,
    counts: queue.counts,
    close() {
      stopped = true;
      clearTimeout(timer);
      cancel();
      socket?.close();
    },
  };
}
