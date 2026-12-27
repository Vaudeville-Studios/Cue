import { z } from "zod";
const reasons = {
  decoder: "The isolated reply decoder stopped or could not start. Restart Cue and check the installation.",
  empty: "The model stopped with no reply text. Check stop sequences and the chat template before trying another swipe.",
  empty_limit: "The model reached its output limit with no reply text. Increase the output budget or reduce reasoning.",
  filtered: "The engine filtered the reply and returned no reply text.",
  offline:
    "Could not reach the engine. Check that it is running on the saved port.",
  request_size:
    "Request too large. Reduce scene context or check the request size limit.",
  response_size:
    "Response too large. Reduce output length or check the response size limit.",
  incomplete:
    "Incomplete generation. The stream ended without a finish reason.",
  format:
    "Unexpected completion format. Check the model's Chat or Text setting.",
  stream: "The engine returned an error in the stream. Check its local log.",
  limits:
    "Minimum length exceeds the output limit. Lower Minimum length in Generation.",
  invalid:
    "The engine returned invalid streaming data. Check its API compatibility.",
};
export const engineIssue = z.strictObject({
  mode: z.enum(["text", "chat"]),
  reason: z.union([
    z.int().min(100).max(599),
    z.enum(Object.keys(reasons) as (keyof typeof reasons)[]),
  ]),
});
export type EngineIssue = z.infer<typeof engineIssue>;
export function describeIssue({ mode, reason }: EngineIssue) {
  const name = mode === "text" ? "Text" : "Chat";
  const path = mode === "text" ? "/v1/completions" : "/v1/chat/completions";
  if (typeof reason !== "number")
    return name + " (" + path + "). " + reasons[reason];
  const advice =
    reason === 404 || reason === 405
      ? "Check the port, model and completion mode in Cue."
      : reason === 401 || reason === 403
        ? "Check the saved local API key in Cue."
        : reason === 400 || reason === 422
          ? "Check enabled samplers, model format and context length."
          : reason === 413
            ? "Reduce the scene context length."
            : reason === 429
              ? "Wait for the engine to free up before retrying."
              : "Check the local engine log and loaded model.";
  return name + " returned HTTP " + reason + " at " + path + ". " + advice;
}
export class EngineFailure extends Error {
  constructor(
    readonly issue: EngineIssue,
    readonly port: number,
  ) {
    super(describeIssue(issue));
  }
}
