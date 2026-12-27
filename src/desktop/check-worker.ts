import type { isolatedDecoder } from "./decoder-process";
export async function checkWorker(start: ReturnType<typeof isolatedDecoder>) {
  const relay = await start.relay(AbortSignal.timeout(10000));
  try {
    const id = crypto.randomUUID(),
      session = crypto.randomUUID();
    const result = await relay.parse(
      JSON.stringify({ op: "next", id, session }),
    );
    if (result.op !== "next" || result.id !== id || result.session !== session)
      throw Error("Relay worker check failed");
  } finally {
    await relay.close();
  }
  const decoder = await start(false, AbortSignal.timeout(10000));
  try {
    const value = await decoder.decode([
      'data: {"choices":[{"delta":{"content":"trial"},"finish_reason":"stop"}]}',
    ]);
    if (!("text" in value) || value.text !== "trial" || value.reason !== "stop")
      throw Error();
    console.log("Isolated worker ready");
  } finally {
    await decoder.close();
  }
}
