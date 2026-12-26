import { randomUUID } from "node:crypto";
import { localId, type Chat, type Proof, type Event } from "../shared/protocol";
import { type Budget, KiB } from "../shared/limits";
export const fail = (message: string, status = 400) =>
  Response.json({ error: { message } }, { status });
type Update = Exclude<Event, { op: "inventory" }>;
type Job = {
  id: string;
  receive: (e: Update) => void;
  stop: (reason: string) => void;
};
export type Peer = {
  session: string;
  models: string[];
  labels?: string;
  max: number;
  jobs: Map<string, Job>;
  limits: Budget;
  send: (data: object) => void;
  close: () => void;
};
export function run(
  peer: Peer,
  body: Chat,
  signal: AbortSignal,
  proof: Proof,
): Promise<Response> {
  if (peer.jobs.size >= peer.limits.parallel + peer.limits.queued)
    return Promise.resolve(fail("Computer busy", 429));
  if (body.max_tokens > peer.max)
    return Promise.resolve(fail("Output exceeds desktop limit"));
  const duration = peer.limits.seconds * 1000,
    id = randomUUID(),
    deadline = Date.now() + duration;
  const base = {
    id: "chatcmpl-" + id,
    created: Math.floor(Date.now() / 1000),
    model: body.model,
  };
  return new Promise((resolve) => {
    let stream: ReadableStreamDefaultController<Uint8Array> | undefined,
      content = "",
      size = 0,
      ack = false,
      waiting = false;
    const send = (op: string) => peer.send({ op, id });
    const budget = peer.limits.responseKiB * KiB;
    const emit = (frame: object | "[DONE]") => {
      const payload = frame === "[DONE]" ? frame : JSON.stringify(frame);
      const bytes = new TextEncoder().encode("data: " + payload + "\n\n");
      if (bytes.length > budget - size) return false;
      size += bytes.length;
      stream!.enqueue(bytes);
      return true;
    };
    const release = () => {
      peer.jobs.delete(id);
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
    };
    function stop(reason: string) {
      if (!peer.jobs.has(id)) return;
      release();
      send("cancel");
      if (stream) {
        if (stream.desiredSize !== null && !signal.aborted) {
          emit({ error: { message: reason } });
          stream.close();
        }
      } else resolve(fail(reason, 502));
    }
    const abort = () => stop("Cancelled");
    const timer = setTimeout(() => stop("Timed out"), duration);
    signal.addEventListener("abort", abort, { once: true });
    peer.jobs.set(id, {
      id,
      stop,
      receive(e) {
        if (e.id !== id) return;
        if (e.op === "error") return stop(e.code);
        if (e.op === "ack" && !ack) {
          ack = true;
          if (body.stream) {
            resolve(
              new Response(
                new ReadableStream<Uint8Array>({
                  start(c) {
                    stream = c;
                    if (e.queued)
                      c.enqueue(new TextEncoder().encode(": queued\n\n"));
                  },
                  pull() {
                    if (waiting) {
                      waiting = false;
                      send("next");
                    }
                  },
                  cancel() {
                    stream = undefined;
                    abort();
                  },
                }),
                {
                  headers: {
                    "content-type": "text/event-stream",
                    "cache-control": "no-store",
                    "x-accel-buffering": "no",
                  },
                },
              ),
            );
          }
          return;
        }
        if (!ack || waiting || e.op === "ack") return stop("Unexpected event");
        if (e.op === "delta") {
          if (stream) {
            if (
              !emit({
                ...base,
                object: "chat.completion.chunk",
                choices: [
                  { index: 0, delta: { content: e.text }, finish_reason: null },
                ],
              })
            )
              return stop("Output limit");
          } else {
            if ((size += Buffer.byteLength(e.text)) > budget)
              return stop("Output limit");
            content += e.text;
          }
          if (stream && (stream.desiredSize ?? 0) <= 0) waiting = true;
          else send("next");
          return;
        }
        if (stream) {
          if (
            !emit({
              ...base,
              object: "chat.completion.chunk",
              choices: [{ index: 0, delta: {}, finish_reason: e.reason }],
            })
          )
            return stop("Output limit");
          if (
            e.usage &&
            body.stream_options?.include_usage &&
            !emit({
              ...base,
              object: "chat.completion.chunk",
              choices: [],
              usage: e.usage,
            })
          )
            return stop("Output limit");
          if (!emit("[DONE]")) return stop("Output limit");
          release();
          stream.close();
        } else {
          const json = JSON.stringify({
            ...base,
            object: "chat.completion",
            choices: [
              {
                index: 0,
                message: { role: "assistant", content },
                finish_reason: e.reason,
              },
            ],
            usage: e.usage,
          });
          if (Buffer.byteLength(json) > budget) return stop("Output limit");
          release();
          resolve(
            new Response(json, {
              headers: { "content-type": "application/json" },
            }),
          );
        }
      },
    });
    if (signal.aborted) return abort();
    peer.send({
      op: "generate_text",
      proof,
      id,
      deadline,
      body: { ...body, model: localId(body.model) },
    });
  });
}
