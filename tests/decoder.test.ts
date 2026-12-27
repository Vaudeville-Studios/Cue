import { expect, test } from "bun:test";
import { join } from "node:path";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { chat } from "../src/shared/protocol";
import { adapters } from "../src/desktop/engine";
import { isolatedDecoder } from "../src/desktop/decoder-process";
import { configureTestEngines } from "./test-engines";

const worker = join(import.meta.dir, "../src/desktop/decoder-worker.ts");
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
    await run(path);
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

test.skipIf(process.platform === "darwin")(
  "worker process policy blocks child launch",
  () => {
    const trial = `
    import { confineDecoder } from "./src/desktop/decoder-policy";
    import { readFileSync } from "node:fs";
    import { dlopen } from "bun:ffi";
    const socket = process.platform === "linux"
      ? dlopen("libc.so.6", { socket: { args: ["i32","i32","i32"], returns: "i32" } }).symbols.socket
      : undefined;
    if (socket && socket(2, 1, 0) < 0) process.exit(5);
    const run = () => Bun.spawnSync([process.execPath, "--version"]).success;
    if (!run()) process.exit(2);
    const file = "./package.json";
    readFileSync(file);
    confineDecoder();
    let blocked = false;
    try { blocked = !run(); } catch { blocked = true; }
    if (!blocked) process.exit(3);
    if (process.platform === "linux") {
      if (socket(2, 1, 0) !== -1) process.exit(6);
      let denied = false;
      try { readFileSync(file); } catch (error) { denied = error.code === "EPERM"; }
      if (!denied) process.exit(4);
    }
    process.exit(0);
  `;
    const trialRun = Bun.spawnSync([process.execPath, "--no-env-file", "-"], {
      stdin: Buffer.from(trial),
      cwd: join(import.meta.dir, ".."),
      timeout: 4000,
    });
    expect(trialRun.exitCode).toBe(0);
  },
);
