import { model, usage, type Chat } from "./protocol";
import { z } from "zod";
const engines = {
  lmstudio: "http://127.0.0.1:1234/v1",
  ollama: "http://127.0.0.1:11434/v1",
};
export type Engine = keyof typeof engines;
export async function* lines(response: Response) {
  if (!response.ok || !response.body) throw Error("Engine unavailable");
  let buffer = "",
    size = 0;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  for await (const chunk of response.body) {
    if ((size += chunk.length) > 4194304) throw Error("Response too large");
    buffer += decoder.decode(chunk, { stream: true });
    const parts = buffer.split("\n");
    buffer = parts.pop()!;
    if (buffer.length > 131072) throw Error("Frame too large");
    yield* parts;
  }
  yield buffer + decoder.decode();
}
export function adapters(request: typeof fetch = fetch) {
  async function discover(engine: Engine) {
    try {
      const response = await request(engines[engine] + "/models", {
        redirect: "error",
        signal: AbortSignal.timeout(2500),
      });
      let raw = "";
      for await (const line of lines(response)) raw += line + "\n";
      const list = z
        .object({ data: z.array(z.object({ id: z.string() })).max(2048) })
        .parse(JSON.parse(raw));
      return list.data
        .map((x) => engine + "/" + x.id)
        .filter((x) => model.safeParse(x).success && !/:cloud$/.test(x));
    } catch {
      return [];
    }
  }
  async function generate(
    body: Chat,
    signal: AbortSignal,
    write: (text: string) => Promise<void>,
  ) {
    const engine = model.parse(body.model).split("/")[0] as Engine;
    const res = await request(engines[engine] + "/chat/completions", {
      method: "POST",
      signal,
      redirect: "error",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ...body,
        model: body.model.slice(engine.length + 1),
        stream: true,
        stream_options: { include_usage: true },
      }),
    });
    let reason: "length" | "stop" | "content_filter" | undefined,
      stats: z.infer<typeof usage> | undefined;
    for await (const line of lines(res)) {
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") break;
      const frame = JSON.parse(data);
      if (frame.error) throw Error("Engine error");
      if (frame.usage) stats = usage.strip().parse(frame.usage);
      const choice = frame.choices?.[0];
      if (choice?.delta?.content)
        await write(z.string().max(32768).parse(choice.delta.content));
      if (choice?.finish_reason)
        reason = z
          .enum(["length", "stop", "content_filter"])
          .parse(choice.finish_reason);
    }
    if (!reason) throw Error("Incomplete generation");
    return { reason, usage: stats };
  }
  return { discover, generate };
}
