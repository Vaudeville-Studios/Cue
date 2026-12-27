import { maxPacket } from "./decoder-wire";
import { EngineFailure } from "./engine-issue";
import { management } from "./management";
import { stillBound } from "./renew";
import { openJob } from "./sealed";
import { fifo } from "./fifo";
import { waitForIssue, type JobAuthorization } from "./job-authorization";
import type { Snapshot } from "./controls";
import { localDefaults } from "./desktop-policy";
import { defaults, effective, KiB, type Budget } from "../shared/limits";
import { z } from "zod";
import { desktopVersion, type saved, type Event } from "../shared/protocol";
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
  async function retryOpen() {
    try {
      const bound = await stillBound(
        pair,
        management(url, policy, stop.signal),
      );
      if (stopped) return;
      if (!bound) {
        if (onRevoked) onRevoked();
        else status("Revoked. Disconnect to clear");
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
    const disconnected = new AbortController();
    const signal = AbortSignal.any([stop.signal, disconnected.signal]);
    const frames = fifo();
    function disconnect() {
      disconnected.abort();
      cancel();
      ws.close();
    }
    function failed() {
      if (signal.aborted) return;
      stopped = true;
      status(
        "Relay isolation failed. Pause sharing and check your Cue installation.",
      );
      disconnect();
    }
    const parser = engine.relay(signal).then(
      (worker) => {
        void worker.exited.then(failed, failed);
        return worker;
      },
      () => {
        failed();
        return null;
      },
    );
    let backlog = 0;
    const send = (frame: Event) => {
      if (ws.readyState === 1 && ws.bufferedAmount < bytes)
        ws.send(JSON.stringify(frame));
      else ws.close();
    };
    ws.onclose = () => {
      disconnected.abort();
      void parser.then((p) => p?.close()).catch(() => {});
      clearTimeout(hello);
      cancel();
      if (!stopped) {
        status("Offline · retrying");
        timer = setTimeout(retryOpen, retry + Math.random() * 300);
        retry = Math.min(retry * 2, 30000);
      }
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
        let msg;
        try {
          const worker = await parser;
          if (!worker) throw Error();
          signal.throwIfAborted();
          msg = await worker.parse(data);
          signal.throwIfAborted();
          if (ws.readyState !== 1) throw Error();
        } finally {
          backlog -= size;
          release();
        }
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
          body.max_tokens > limit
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
          jobs.delete(id);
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
  open();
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
