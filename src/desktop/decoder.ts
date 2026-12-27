import { transcriptWriter } from "./text-completion";
import { engineData } from "./engine-data";
import { z } from "zod";
import { finish, usage } from "../../sdk/src/schema";

export const reply = z.union([
  z.strictObject({
    text: z.string(),
    done: z.boolean(),
    reason: finish.optional(),
    stats: usage.optional(),
  }),
  z.strictObject({ error: z.enum(["invalid", "stream", "format"]) }),
]);
export type Decoder = ReturnType<typeof engineData> & {
  decode: (data: Uint8Array | null) => Promise<z.infer<typeof reply>>;
  close: () => void | Promise<void>;
};
export type StartDecoder = (
  raw: boolean,
  signal: AbortSignal,
) => Promise<Decoder>;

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

export const decoder: StartDecoder = async (raw) => {
  let reason: z.infer<typeof finish> | undefined;
  let stats: z.infer<typeof usage> | undefined;
  const engine = engineData(raw);
  const utf8 = new TextDecoder("utf-8", { fatal: true });
  let pending = "",
    clean = "",
    filter: ReturnType<typeof transcriptWriter> | undefined;
  return {
    ...engine,
    async prepare(messages, stop) {
      if (raw)
        filter = transcriptWriter(async (part) => {
          clean += part;
        }, stop);
      return engine.prepare(messages);
    },
    async decode(data) {
      let lines;
      try {
        lines = (
          pending + utf8.decode(data ?? undefined, { stream: data !== null })
        ).split("\n");
        pending = data === null ? "" : lines.pop()!;
      } catch {
        return { error: "invalid" };
      }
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
          return { error: "invalid" };
        }
        const decoded = event.safeParse(parsed);
        if (!decoded.success)
          return {
            error: z.object({ error: z.object({}) }).safeParse(parsed).success
              ? "stream"
              : "invalid",
          };
        const frame = decoded.data;
        if (frame.usage) stats = frame.usage;
        const choice = frame.choices[0];
        if (!choice) continue;
        if (
          reason ||
          (raw
            ? choice.delta != null || choice.text == null
            : choice.text != null)
        )
          return { error: "format" };
        text += raw ? choice.text! : (choice.delta?.content ?? "");
        if (choice.finish_reason) reason = choice.finish_reason;
      }
      if (filter) {
        clean = "";
        await filter(text, done || data === null);
        text = clean;
      }
      return { text, done, reason, stats };
    },
    close() {},
  };
};
