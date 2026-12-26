import type { Chat } from "./protocol";

const stops = ["\nUser:", "\nSystem:", "\nAssistant:"];
const roles = { system: "System", user: "User", assistant: "Assistant" };

export function completionBody({ messages, ...params }: Chat) {
  const turns = messages.map(
    ({ role, content }) => roles[role] + ": " + content,
  );
  if (messages.at(-1)?.role !== "assistant") turns.push("Assistant:");
  return { ...params, prompt: turns.join("\n"), stop: stops };
}

// Keep only a possible partial boundary between engine frames.
export function transcriptWriter(write: (text: string) => Promise<void>) {
  let pending = "",
    stopped = false;
  return async (chunk: string, final = false) => {
    if (stopped) return;
    const text = pending + chunk;
    let end = text.length;
    for (const stop of stops) {
      const at = text.indexOf(stop);
      if (at >= 0) {
        stopped = true;
        end = Math.min(end, at);
      }
    }
    if (!stopped && !final) {
      const start = text.lastIndexOf("\n");
      if (
        start >= 0 &&
        stops.some((stop) => stop.startsWith(text.slice(start)))
      )
        end = start;
    }
    pending = stopped ? "" : text.slice(end);
    if (end) await write(text.slice(0, end));
  };
}
