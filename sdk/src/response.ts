export class CueError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "CueError";
  }
}
export async function* read(response: Response | Request, max: number) {
  if (!response.body) throw new CueError(502, "Empty Cue response");
  const reader = response.body.getReader(),
    decoder = new TextDecoder("utf8", { fatal: true, ignoreBOM: true });
  let bytes = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if ((bytes += value.length) > max)
        throw new CueError(502, "Cue response limit exceeded");
      yield decoder.decode(value, { stream: true });
    }
    yield decoder.decode();
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export async function readJson(
  input: Response | Request,
  max: number,
): Promise<unknown> {
  if (input instanceof Response && !input.ok) {
    await input.body?.cancel();
    throw new CueError(input.status, "Cue request failed");
  }
  let text = "";
  for await (const part of read(input, max)) text += part;
  return JSON.parse(text);
}
