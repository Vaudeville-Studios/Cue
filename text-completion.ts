import type { applySamplers } from "./samplers";

const stops = ["\nUser:", "\nSystem:", "\nAssistant:"];
const roles = { system: "System", user: "User", assistant: "Assistant" };

export function completionBody({
  messages,
  ...params
}: ReturnType<typeof applySamplers>) {
  const turns = messages.map(
    ({ role, content }) => roles[role] + ": " + content,
  );
  if (messages.at(-1)?.role !== "assistant") turns.push("Assistant:");
  return {
    ...params,
    prompt: turns.join("\n"),
    stop: "stop" in params && params.stop ? params.stop : stops,
  };
}

// Keep only a possible partial boundary between engine frames.
export function transcriptWriter(
  write: (text: string) => Promise<void>,
  custom?: string[],
) {
  const boundaries = custom ? [...stops, ...custom] : stops;
  let pending = "",
    stopped = false;
  return async (chunk: string, final = false) => {
    if (stopped) return;
    const text = pending + chunk;
    let end = text.length;
    for (const stop of boundaries) {
      const at = text.indexOf(stop);
      if (at >= 0) {
        stopped = true;
        end = Math.min(end, at);
      }
    }
    if (!stopped && !final) {
      for (const stop of boundaries) {
        for (let n = Math.min(stop.length - 1, text.length); n > 0; n--) {
          if (text.endsWith(stop.slice(0, n))) {
            end = Math.min(end, text.length - n);
            break;
          }
        }
      }
    }
    pending = stopped ? "" : text.slice(end);
    if (end) await write(text.slice(0, end));
  };
}
