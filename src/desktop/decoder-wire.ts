// One newline-delimited JSON value per turn. No unsolicited messages.
export const maxPacket = 32 * 1024 * 1024;
export async function* packets(
  pipe: AsyncIterable<Uint8Array>,
  limit = () => maxPacket,
) {
  let parts: Buffer[] = [];
  let bytes = 0;
  const utf8 = new TextDecoder("utf-8", { fatal: true });
  for await (const chunk of pipe) {
    bytes += chunk.byteLength;
    if (bytes > limit()) throw Error("Decoder packet too large");
    const end = chunk.indexOf(10);
    if (end !== -1 && end !== chunk.length - 1)
      throw Error("Unexpected packet");
    parts.push(Buffer.from(chunk));
    if (end === -1) continue;
    const value: unknown = JSON.parse(utf8.decode(Buffer.concat(parts)));
    parts = [];
    bytes = 0;
    yield value;
  }
  if (bytes) throw Error("Incomplete packet");
}
