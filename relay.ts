import { randomUUID } from "node:crypto";
import type { Chat, Event } from "./protocol";
import { duration } from "./protocol";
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
  max: number;
  job?: Job;
  send: (data: object) => void;
  close: () => void;
};
export function run(
  peer: Peer,
  body: Chat,
  signal: AbortSignal,
): Promise<Response> {
  if (peer.job) return Promise.resolve(fail("Computer busy", 429));
  if (body.max_tokens > peer.max)
    return Promise.resolve(fail("Output exceeds desktop limit"));
  const id = randomUUID(),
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
    const emit = (frame: object) =>
      stream!.enqueue(
        new TextEncoder().encode("data: " + JSON.stringify(frame) + "\n\n"),
      );
    const release = () => {
      delete peer.job;
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
    };
    function stop(reason: string) {
      if (peer.job?.id !== id) return;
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
    peer.job = {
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
          if ((size += Buffer.byteLength(e.text) + 32) > 2097152)
            return stop("Output limit");
          if (stream)
            emit({
              ...base,
              object: "chat.completion.chunk",
              choices: [
                { index: 0, delta: { content: e.text }, finish_reason: null },
              ],
            });
          else content += e.text;
          if (stream && (stream.desiredSize ?? 0) <= 0) waiting = true;
          else send("next");
          return;
        }
        release();
        if (stream) {
          emit({
            ...base,
            object: "chat.completion.chunk",
            choices: [{ index: 0, delta: {}, finish_reason: e.reason }],
          });
          if (e.usage && body.stream_options?.include_usage)
            emit({
              ...base,
              object: "chat.completion.chunk",
              choices: [],
              usage: e.usage,
            });
          stream.enqueue(new TextEncoder().encode("data: [DONE]\n\n"));
          stream.close();
        } else
          resolve(
            Response.json({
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
            }),
          );
      },
    };
    if (signal.aborted) return abort();
    peer.send({
      op: "generate_text",
      id,
      deadline,
      body: { ...body, model: body.model.slice(37) },
    });
  });
}
