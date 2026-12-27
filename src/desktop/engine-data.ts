import { z } from "zod";
import { chat } from "../../sdk/src/schema";
import { samplers } from "./samplers";
import { transcript } from "./text-completion";

// No engine address, model selection, credentials or execution controls on this channel.
const candidate = z.strictObject({
  id: z.string(),
  type: z.string().nullish(),
  status: z.string().nullish(),
  remote_host: z.string().nullish(),
  remote_model: z.string().nullish(),
});
export const candidates = z.array(candidate);
// Normalize KoboldCpp's model status inside the worker, before crossing IPC.
const listed = candidate.strip().extend({
  status: z.union([
    candidate.shape.status,
    z.strictObject({ value: z.string() }).transform(({ value }) => value),
  ]),
});
const catalog = z.object({ data: z.array(listed) });
export const messages = chat.shape.messages;
export const prompt = z.strictObject({ prompt: z.string() });
export const turns = z.strictObject({ messages });
export const operation = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("discover"), data: z.base64() }),
  z.strictObject({
    op: z.literal("prepare"),
    messages,
    stop: samplers.shape.stop,
  }),
  z.strictObject({ op: z.literal("decode"), data: z.base64().nullable() }),
]);
export const engineData = (raw: boolean) => ({
  async discover(data: Uint8Array) {
    return catalog.parse(
      JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(data)),
    ).data;
  },
  async prepare(input: z.infer<typeof messages>, _stop?: string[]) {
    return raw ? { prompt: transcript(input) } : { messages: input };
  },
});
