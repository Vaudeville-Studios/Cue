import { workerName } from "../src/desktop/worker-name";
import { compileWorker } from "../scripts/build-worker";
import { expect, test } from "bun:test";
import { join } from "node:path";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { chat } from "../src/shared/protocol";
import { adapters } from "../src/desktop/engine";
import { isolatedDecoder } from "../src/desktop/decoder-process";
import { configureTestEngines } from "./test-engines";

const worker = join(import.meta.dir, "../dist", workerName);
const job = chat.parse({
  model: "ollama/test",
  messages: [{ role: "user", content: "synthetic" }],
});
for (const mode of ["chat", "text"] as const) {
  test(
    "isolated " + mode + " decoder streams through the engine boundary",
    async () => {
      const text = "test".repeat(30000);
      const event = mode === "text" ? { text } : { delta: { content: text } };
      const client = await configureTestEngines(
        adapters(
          async () => ({
            status: 200,
            body: (async function* () {
              for (const frame of [
                { choices: [event] },
                {
                  choices: [
                    {
                      ...(mode === "text" ? { text: "" } : {}),
                      finish_reason: "stop",
                    },
                  ],
                },
                {
                  choices: [],
                  usage: {
                    prompt_tokens: 1,
                    completion_tokens: 3,
                    total_tokens: 4,
                  },
                },
              ])
                yield Buffer.from("data: " + JSON.stringify(frame) + "\n");
              yield Buffer.from("data: [DONE]\n");
            })(),
          }),
          undefined,
          isolatedDecoder(worker),
        ),
      );
      let output = "";
      const result = await client.generate(
        job,
        AbortSignal.timeout(4000),
        async (delta) => {
          output += delta;
        },
        undefined,
        mode,
      );
      expect(result.reason).toBe("stop");
      expect(result.usage?.total_tokens).toBe(4);
      expect(output.length).toBe(text.length);
      expect(output === text).toBe(true);
    },
  );
}
test("decoder has no recovery path to local parsing if startup fails", async () => {
  let requests = 0;
  const client = await configureTestEngines(
    adapters(
      async () => {
        requests++;
        throw Error();
      },
      undefined,
      isolatedDecoder(worker + ".missing"),
    ),
  );
  const result = await client
    .generate(job, AbortSignal.timeout(4000), async () => {})
    .catch((error: unknown) => error);
  expect(result).toBeInstanceOf(Error);
  expect(String(result)).toMatch(/decoder/);
  expect(requests).toBe(0);
});

async function withScript(
  source: string,
  run: (path: string) => Promise<void>,
) {
  const dir = mkdtempSync(join(tmpdir(), "cue-test-"));
  try {
    const path = join(dir, "fixture.js");
    writeFileSync(path, source);
    const executable = join(dir, workerName);
    compileWorker(executable, undefined, path);
    await run(executable);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
test("rejects extra IPC fields before forwarding text", async () => {
  await withScript(
    `
    const input = Bun.stdin.stream();
    const output = Bun.stdout.writer();
    output.write(JSON.stringify("ready")+"\\n"); await output.flush();
    for await (const chunk of input) {
      output.write(JSON.stringify({text:"bad", done:true, path:"invalid"})+"\\n"); await output.flush();
    }`,
    async (path) => {
      const parser = await isolatedDecoder(path)(
        false,
        AbortSignal.timeout(4000),
      );
      const result = await parser
        .decode(["data: test"])
        .catch((error: unknown) => error);
      expect(result).toBeInstanceOf(Error);
      await parser.close();
    },
  );
});
test("aborting a stalled decoder ends a pending read", async () => {
  await withScript(
    'console.log(JSON.stringify("ready")); setInterval(()=>{},1000)',
    async (path) => {
      const controller = new AbortController();
      const parser = await isolatedDecoder(path)(false, controller.signal);
      const pending = parser.decode(["data: test"]);
      setTimeout(() => controller.abort(), 20);
      const result = await pending.catch((error: unknown) => error);
      expect(result).toBeInstanceOf(Error);
      await parser.close();
    },
  );
});

test("discovery distinguishes a missing sandbox from an offline engine", async () => {
  const client = await configureTestEngines(
    adapters(
      async () => Response.json({ data: [{ id: "test" }] }),
      undefined,
      isolatedDecoder(worker + ".missing"),
    ),
  );
  expect(await client.discover("ollama")).toEqual({
    models: [],
    state: "isolation",
  });
});
test("changing a profile during worker startup prevents forwarding a pending prompt", async () => {
  let sent = false;
  const client = await configureTestEngines(
    adapters(
      async () => {
        sent = true;
        throw Error();
      },
      undefined,
      Object.assign(
        async (raw: boolean, signal: AbortSignal) => {
          await client.local.update("ollama", { engine: "ollama", port: 9999 });
          return isolatedDecoder(worker)(raw, signal);
        },
        { relay: isolatedDecoder(worker).relay },
      ),
    ),
  );
  await expect(
    client.generate(job, AbortSignal.timeout(4000), async () => {}),
  ).rejects.toThrow();
  expect(sent).toBe(false);
});

test("shutdown closes a live worker and rejects late launches", async () => {
  const workers = isolatedDecoder(worker),
    signal = AbortSignal.timeout(4000);
  const parser = await workers(false, signal);
  await workers.shutdown();
  await expect(parser.decode(["data: [DONE]"])).rejects.toThrow();
  await expect(workers(false, signal)).rejects.toThrow();
  await parser.close();
});

test("relay worker rejects malformed or extra data and never substitutes a different command", async () => {
  const message = {
    op: "next",
    id: crypto.randomUUID(),
    session: crypto.randomUUID(),
  };
  const check = async (path: string, json: string) => {
    const worker = await isolatedDecoder(path).relay(AbortSignal.timeout(5000));
    try {
      const failure = await worker.parse(json).catch((error: unknown) => error);
      expect(failure).toBeInstanceOf(Error);
    } finally {
      await worker.close();
    }
  };
  await check(worker, "{");
  await check(worker, JSON.stringify({ ...message, extra: true }));
  await withScript(
    `
    const out=Bun.stdout.writer();
    out.write('"ready"\\n');await out.flush();
    for await(const chunk of Bun.stdin.stream()) {
      out.write(JSON.stringify(${JSON.stringify({ ...message, op: "cancel" })})+"\\n");await out.flush();
    }`,
    (path) => check(path, JSON.stringify(message)),
  );
}, 15000);
