import { z } from "zod";
import { chat } from "../../sdk/src/schema";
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
const catalog = z.object({ data: z.array(candidate.strip()) });
export const messages = chat.shape.messages;
export const prompt = z.strictObject({ prompt: z.string() });
export const turns = z.strictObject({ messages });
export const operation = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("discover"), json: z.string() }),
  z.strictObject({ op: z.literal("prepare"), messages }),
  z.strictObject({ op: z.literal("decode"), lines: z.array(z.string()) }),
]);
export const engineData = (raw: boolean) => ({
  async discover(json: string) {
    return catalog.parse(JSON.parse(json)).data;
  },
  async prepare(input: z.infer<typeof messages>) {
    return raw ? { prompt: transcript(input) } : { messages: input };
  },
});
