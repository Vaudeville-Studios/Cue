import { defaults } from "../shared/limits";
import type { isolatedDecoder } from "./decoder-process";
export async function checkWorker(start: ReturnType<typeof isolatedDecoder>) {
  const device = await start.device(AbortSignal.timeout(10000));
  try {
    const result = await device.read("/binding", '{"bound":true}');
    if (!("bound" in result) || !result.bound)
      throw Error("Receipt worker check failed");
  } finally {
    await device.close();
  }
  const relay = await start.relay(AbortSignal.timeout(10000));
  try {
    const id = crypto.randomUUID(),
      session = crypto.randomUUID();
    const identity = { account: "fixture", platform: "Cue" };
    const parse = await relay.bind({
      ...identity,
      routes: ["ollama/test"],
      local: defaults,
      limit: 128,
      privateMode: false,
      requests: 10,
    });
    await parse(JSON.stringify({ op: "hello", v: 1, session, ...identity }));
    const { frame: result } = await parse(
      JSON.stringify({ op: "next", id, session }),
    );
    if (result.op !== "next" || result.id !== id || result.session !== session)
      throw Error("Relay worker check failed");
  } finally {
    await relay.close();
  }
  const decoder = await start(false, AbortSignal.timeout(10000));
  try {
    const value = await decoder.decode(
      Buffer.from(
        'data: {"choices":[{"delta":{"content":"trial"},"finish_reason":"stop"}]}\n',
      ),
    );
    if (!("text" in value) || value.text !== "trial" || value.reason !== "stop")
      throw Error();
    console.log("Isolated worker ready");
  } finally {
    await decoder.close();
  }
}
