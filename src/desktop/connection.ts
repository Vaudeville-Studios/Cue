import { maxPacket } from "./decoder-wire";
import { EngineFailure } from "./engine-issue";
import { relaySocket } from "./management";
import { openJob } from "./sealed";
import { fifo } from "./fifo";
import { waitForIssue, type JobAuthorization } from "./job-authorization";
import type { Snapshot } from "./controls";
import { localDefaults } from "./desktop-policy";
import { defaults, KiB, type Budget } from "../shared/limits";
import { z } from "zod";
import { type saved, type Event } from "../shared/protocol";
import { adapters } from "./engine";
export type Pair = z.infer<typeof saved>;
export function connect(
  url: string,
  pair: Pair,
  models: string[],
  limit: number,
  engine: Pick<ReturnType<typeof adapters>, "generate" | "relay">,
  status: (state: string) => void,
  activity: (
    result: Snapshot["recent"][number]["result"],
    ms: number,
    stats: { detail?: string; engine?: string; waitMs: number; tps?: number },
  ) => void,
  local: Budget = defaults,
  report?: (remote: Budget) => void,
  policy = localDefaults,
  authorization?: JobAuthorization,
  hidden?: Awaited<ReturnType<typeof import("./private-inventory").hideModels>>,
  textModels: string[] = [],
  checkBinding?: () => Promise<boolean>,
  onRevoked?: () => void,
) {
  if (url.startsWith("https:") && !authorization)
    throw Error("Missing desktop verifier");
  const stop = new AbortController();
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
  function retryLater() {
    if (stopped) return;
    status("Offline · retrying");
    timer = setTimeout(retryOpen, retry + Math.random() * 300);
    retry = Math.min(retry * 2, 30000);
  }
  async function retryOpen() {
    try {
      if (!checkBinding) return;
      const bound = await checkBinding();
      if (stopped) return;
      if (!bound) {
        if (onRevoked) onRevoked();
        else status("Revoked. Disconnect to clear");
        return;
      }
    } catch {
      return retryLater();
    }
    void open();
  }
  async function open() {
    if (stopped) return;
    status("Connecting");
    const disconnected = new AbortController();
    const signal = AbortSignal.any([stop.signal, disconnected.signal]);
    const frames = fifo();
    const routes = hidden ? [...hidden.routes.keys()] : models;
    let ws: WebSocket;
    function disconnect() {
      disconnected.abort();
      cancel();
      ws?.close();
    }
    function failed() {
      if (signal.aborted) return;
      stopped = true;
      status(
        "Relay isolation failed. Pause sharing and check your Cue installation.",
      );
      disconnect();
    }
    let parse;
    try {
      const worker = await engine.relay(signal);
      void worker.exited.then(failed, failed);
      parse = await worker.bind({
        account: pair.account,
        platform: pair.platform,
        routes,
        limit,
        privateMode: !!hidden,
        local,
        requests: policy.sessionRequests,
      });
      signal.throwIfAborted();
      ws = socket = relaySocket(url, pair.token);
    } catch {
      failed();
      return;
    }
    const hello = setTimeout(() => ws.close(), policy.handshakeMs);
    let backlog = 0;
    const send = (frame: Event) => {
      if (ws.readyState === 1 && ws.bufferedAmount < bytes)
        ws.send(JSON.stringify(frame));
      else ws.close();
    };
    ws.onclose = () => {
      disconnected.abort();
      clearTimeout(hello);
      cancel();
      retryLater();
    };
    ws.onerror = disconnect;
    ws.onmessage = async ({ data }) => {
      if (stopped) return;
      try {
        if (typeof data !== "string" || frames.counts().waiting >= 64)
          throw Error();
        const size = Buffer.byteLength(data);
        if ((backlog += size) > Math.min(bytes * 3 + KiB, maxPacket - 1))
          throw Error();
        const release = await frames.acquire(signal, 1);
        let decision;
        try {
          signal.throwIfAborted();
          decision = await parse(data);
          signal.throwIfAborted();
          if (ws.readyState !== 1) throw Error();
        } finally {
          backlog -= size;
          release();
        }
        const { frame: msg, limits, allowed } = decision;
        const { session } = msg;
        if (msg.op === "hello") {
          clearTimeout(hello);
          retry = 500;
          report?.(msg.limits);
          if (!allowed) {
            status("Select fewer models to meet the relay limit");
            stopped = true;
            ws.close();
            return;
          }
          send({
            op: "inventory",
            session,
            models: routes,
            labels: hidden?.labels,
            limits,
            max_tokens: limit,
          });
          status("Online");
          return;
        }
        if (msg.op !== "generate_text") {
          const target = jobs.get(msg.id);
          if (msg.op === "cancel") target?.controller.abort();
          else target?.next?.();
          return;
        }
        const { id, body, deadline } = msg;
        const resolved = hidden ? hidden.routes.get(body.model) : body.model;
        if (
          !allowed ||
          jobs.size >= limits.parallel + limits.queued ||
          !resolved ||
          !models.includes(resolved)
        ) {
          activity("Request outside sharing limits", 0, { waitMs: 0 });
          send({ op: "error", session, id, code: "unavailable" });
          return;
        }
        const job = new AbortController();
        const entry: { controller: AbortController; next?: () => void } = {
          controller: job,
        };
        jobs.set(id, entry);
        const start = Date.now();
        const expires = Math.min(deadline, start + limits.seconds * 1000);
        const timeout = setTimeout(() => job.abort(), expires - start);
        const queued = queue.counts().active >= limits.parallel;
        const slot = queue
          .acquire(job.signal, limits.parallel)
          .catch(() => undefined);
        status("Generating");
        let started: number | undefined, tps: number | undefined;
        let result: Snapshot["recent"][number]["result"] = "Completed";
        let accepted = false;
        let detail: string | undefined;
        try {
          if (authorization) {
            const issued = await waitForIssue(msg.proof, expires, job.signal);
            job.signal.throwIfAborted();
            if (
              stopped ||
              ws.readyState !== 1 ||
              Date.now() >= expires ||
              !authorization.permits(pair, body, msg.proof)
            ) {
              result =
                issued > Date.now()
                  ? "Check computer clock"
                  : "Request verification failed";
              send({ op: "error", session, id, code: "unavailable" });
              return;
            }
          }
          accepted = true;
          send({
            op: "ack",
            session,
            id,
            ...(queued ? { queued: true as const } : {}),
          });
          await slot;
          started = Date.now();
          job.signal.throwIfAborted();
          if (started >= expires) {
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
          const mode = textModels.includes(resolved) ? "text" : "chat";
          const end = await engine
            .generate(
              { ...(sealed?.body ?? body), model: resolved },
              job.signal,
              sealed
                ? async (text) => write(await sealed.seal({ text }))
                : write,
              limits.responseKiB,
              mode,
              limits.requestKiB,
              sealed?.sampling?.[mode],
            )
            .catch(async (error) => {
              if (error instanceof EngineFailure && !job.signal.aborted) {
                detail = error.message + " Local port " + error.port + ".";
                if (sealed)
                  await write(
                    await sealed.seal({
                      failure:
                        error.issue.reason === "decoder"
                          ? { mode, reason: "incomplete" }
                          : error.issue,
                    }),
                  );
              }
              throw error;
            });
          job.signal.throwIfAborted();
          const elapsed = Date.now() - started;
          if (end.usage && elapsed > 0)
            tps = (end.usage.completion_tokens * 1000) / elapsed;
          if (sealed) await write(await sealed.seal({ end }));
          send({ op: "done", id, session, ...end });
        } catch {
          result = job.signal.aborted
            ? "Cancelled"
            : accepted
              ? "Engine failed"
              : "Request verification failed";
          send({
            op: "error",
            id,
            session,
            code: job.signal.aborted
              ? "cancelled"
              : accepted
                ? "engine_failed"
                : "unavailable",
          });
        } finally {
          clearTimeout(timeout);
          if (jobs.get(id) === entry) jobs.delete(id);
          job.abort();
          (await slot)?.();
          activity(result, Date.now() - start, {
            detail,
            engine: accepted ? resolved.split("/")[0] : undefined,
            waitMs: (started ?? Date.now()) - start,
            tps,
          });
          if (!jobs.size && !stopped && ws.readyState === 1) status("Online");
        }
      } catch {
        disconnect();
      }
    };
  }
  void open();
  return {
    cancel,
    counts: queue.counts,
    close() {
      stopped = true;
      stop.abort();
      clearTimeout(timer);
      cancel();
      socket?.close();
    },
  };
}
