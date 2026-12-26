import { z } from "zod";
import { chat } from "../src/shared/protocol";
import { defaults, KiB } from "../src/shared/limits";

import { samplers } from "../src/desktop/samplers";
const chatInput = samplers.extend(chat.shape);
const completion = chatInput.omit({ messages: true }).extend({
  prompt: z.string().min(1),
  stop: z.array(z.string().min(1)).max(4),
  stream: z.literal(true),
});

// Synthetic engine only. Never log or echo user input.
export function trenchcoat(rehearsal = true) {
  const model = rehearsal ? "astra-in-a-trench-coat" : "fixture";
  const counts = { calls: 0, cancels: 0 };
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    maxRequestBodySize: defaults.requestKiB * KiB,
    async fetch(req) {
      const url = new URL(req.url);
      if (req.headers.has("origin") || url.hostname !== "127.0.0.1")
        return new Response(null, { status: 403 });
      if (req.method === "GET" && url.pathname === "/v1/models")
        return Response.json({
          object: "list",
          data: [{ id: model, object: "model", owned_by: "Cue test fixture" }],
        });
      const raw = url.pathname === "/v1/completions";
      if (
        req.method !== "POST" ||
        (!raw && url.pathname !== "/v1/chat/completions")
      )
        return new Response(null, { status: 404 });
      const input = (raw ? completion : chatInput).safeParse(
        await req.json().catch(() => null),
      );
      if (!input.success || input.data.model !== model)
        return new Response(null, { status: 400 });
      counts.calls++;
      const { stream } = input.data;
      const hold =
        "prompt" in input.data
          ? input.data.prompt.endsWith("User: wait\nAssistant:")
          : input.data.messages.at(-1)?.content.trim() === "wait";
      const words = rehearsal
        ? [
            "Astra adjusts ",
            "the trench coat. ",
            '"Local inference? ',
            'Never heard of her."',
          ]
        : ["hello"];
      if (!stream)
        return Response.json({
          model,
          object: "chat.completion",
          choices: [
            {
              index: 0,
              message: { role: "assistant", content: words.join("") },
              finish_reason: "stop",
            },
          ],
        });
      const encode = (content?: string) =>
        new TextEncoder().encode(
          "data: " +
            JSON.stringify({
              model,
              object: raw ? "text_completion" : "chat.completion.chunk",
              choices: [
                {
                  index: 0,
                  ...(raw
                    ? { text: content ?? "" }
                    : { delta: content ? { content } : {} }),
                  finish_reason: content ? null : "stop",
                },
              ],
            }) +
            "\n\n",
        );
      let i = 0;
      const body = new ReadableStream<Uint8Array>({
        async pull(out) {
          if (hold && i > 0) return;
          if (i < words.length) {
            if (i && rehearsal) await Bun.sleep(180);
            if (!req.signal.aborted) out.enqueue(encode(words[i++]));
            return;
          }
          out.enqueue(encode());
          out.enqueue(new TextEncoder().encode("data: [DONE]\n\n"));
          out.close();
        },
      });
      req.signal.addEventListener("abort", () => counts.cancels++, {
        once: true,
      });
      return new Response(body, {
        headers: { "Content-Type": "text/event-stream" },
      });
    },
  });
  return { server, counts, model };
}
if (import.meta.main) {
  const { server, model } = trenchcoat();
  console.log(
    model +
      " (scripted test engine) at " +
      server.url.origin +
      "/v1. Send wait to test cancellation. Ctrl+C stops it.",
  );
}
