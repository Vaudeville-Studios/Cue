import { expect, test } from "bun:test";
import { run, type Peer } from "../src/relay/relay";
import { defaults, KiB } from "../src/shared/limits";
import { chat, secret } from "../src/shared/protocol";
test("serialized stream including terminal frames fits exactly or fails", async () => {
  async function generate(bytes: number) {
    const session = crypto.randomUUID();
    const peer: Peer = {
      session,
      jobs: new Map(),
      models: [],
      max: 1024,
      limits: { ...defaults, responseKiB: 1 },
      send() {},
      close() {},
    };
    const result = run(
      peer,
      chat.parse({
        model: "test",
        max_tokens: 64,
        stream: true,
        messages: [{ role: "user", content: "test" }],
      }),
      new AbortController().signal,
      { app: secret() },
    );
    const job = [...peer.jobs.values()][0];
    const event = { id: job.id, session };
    job.receive({ ...event, op: "ack" });
    const output = (await result).text();
    job.receive({ ...event, op: "delta", text: "a".repeat(bytes) });
    job.receive({ ...event, op: "done", reason: "stop" });
    return output;
  }
  const overhead = (await generate(1)).length - 1;
  expect((await generate(KiB - overhead)).length).toBe(KiB);
  const over = await generate(KiB - overhead + 1);
  expect(over).not.toContain("[DONE]");
  expect(over.length).toBeLessThanOrEqual(KiB);
});
