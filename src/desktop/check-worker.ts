import type { StartDecoder } from "./decoder";
export async function checkWorker(start: StartDecoder) {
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
