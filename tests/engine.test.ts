import { direct } from "../src/desktop/loopback";
import { join } from "node:path";
import { workerName } from "../src/desktop/worker-name";
import { isolatedDecoder } from "../src/desktop/decoder-process";
import { configureTestEngines, testWorkers } from "./test-engines";
import { test, expect } from "bun:test";
import { trenchcoat } from "../scripts/trenchcoat";
import { adapters } from "./test-engines";
import { engineNames } from "../src/shared/catalog";
import { chat } from "../src/shared/protocol";
function fixture(body: string, status = 200) {
  return configureTestEngines(adapters(async () => new Response(body, { status })));
}
test("discovery keeps chat candidates and skips explicit remote or embedding entries", async () => {
  const rows = [
    { id: "org/chat:4b", status: "loaded" },
    { id: "x:120b-cloud" },
    { id: "x:CLOUD" },
    { id: "y", remote_host: "https://example.invalid" },
    { id: "z", type: "embedding" },
  ];
  const inventory = await (await fixture(JSON.stringify({ data: rows }))).discover(
    "ollama",
  );
  expect(inventory.models).toEqual(["ollama/org/chat:4b"]);
  expect(inventory.modelStates).toEqual({ "ollama/org/chat:4b": "Loaded" });
});
test("KoboldCpp 1.127.1 reports loaded models through a nested status", async () => {
  const id = "koboldcpp/example-Q4_K_M";
  const client = adapters(async () => Response.json({
    object: "list",
    data: [{
      id, object: "model", created: 1700000000, owned_by: "koboldcpp",
      status: { value: "loaded" }, permission: [], root: "koboldcpp",
    }],
  }), undefined, testWorkers);
  await client.local.restore({ load: async () => null, store: async () => {} });
  await client.local.update("koboldcpp", { engine: "koboldcpp", port: 5001 });
  const inventory = await client.discover("koboldcpp");
  expect(inventory.state).toBe("ready");
  expect(inventory.models).toEqual(["koboldcpp/" + id]);
  expect(inventory.modelStates).toEqual({ ["koboldcpp/" + id]: "Loaded" });
});
test("discovery rejects malformed nested status values", async () => {
  const client = await fixture(JSON.stringify({ data: [{ id: "chat", status: { value: 42 } }] }));
  expect((await client.discover("ollama")).state).toBe("unavailable");
});
test("discovery distinguishes auth errors from missing API routes", async () => {
  expect((await (await fixture("", 401)).discover("ollama")).state).toBe("auth");
  expect((await (await fixture("", 404)).discover("ollama")).state).toBe("route");
});
const job = chat.parse({
  model: "ollama/test",
  messages: [{ role: "user", content: "hi" }],
});
const end = 'data: {"choices":[{"finish_reason":"stop"}]}\r\n\r\n';
const text = 'data: {"choices":[{"delta":{"content":"ok"}}]}\r\n\r\n';
test("a stop with no visible answer is not a completed reply", async () => {
  for (const body of [end, text.replace("ok", "  ") + end]) {
    const engine = await fixture(body);
    await expect(engine.generate(job, new AbortController().signal, async () => {}))
      .rejects.toThrow(/no reply text/i);
  }
});
test("rejects extra text after finish and multiple choices", async () => {
  for (const body of [end + text, text + 'data: {"choices":[{},{}]}\n\n' + end])
    await expect(
      (await fixture(body)).generate(job, new AbortController().signal, async () => {}),
    ).rejects.toThrow();
});
test("ignores keepalives and accepts a separate usage event", async () => {
  const usage = { prompt_tokens: 2, completion_tokens: 1, total_tokens: 3 };
  const result = await (await fixture(
    ":ping\n\n" +
      text +
      end +
      "data: " +
      JSON.stringify({ choices: [], usage }) +
      "\n\ndata: [DONE]\n\n",
  )).generate(job, new AbortController().signal, async () => {});
  expect(result).toEqual({ reason: "stop", usage });
});
test("local API keys stay off environment proxies and redirects", async () => {
  let reached = 0,
    leaks = 0;
  const proxy = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch() {
      leaks++;
      return new Response("unexpected");
    },
  });
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(req) {
      if (req.headers.get("Authorization") === "Bearer synthetic") reached++;
      return Response.redirect(proxy.url.href);
    },
  });
  try {
    const child = Bun.spawn(
      [
        process.execPath,
        "--no-env-file",
        "-e",
        `import {adapters} from "./test-engines";
 const a=adapters();await a.local.restore({load:async()=>JSON.stringify([{engine:"mlx",port:${server.port},key:"synthetic"}])});
 console.log((await a.discover("mlx")).state)`,
      ],
      {
        cwd: import.meta.dir,
        env: { HTTP_PROXY: proxy.url.href, http_proxy: proxy.url.href },
        stdout: "pipe",
      },
    );
    expect(await child.exited).toBe(0);
    expect((await child.stdout.text()).trim()).toBe("unavailable");
    expect({ reached, leaks }).toEqual({ reached: 1, leaks: 0 });
  } finally {
    server.stop(true);
    proxy.stop(true);
  }
});
test("coalesces ready deltas and preserves split UTF-8 without waiting for another read", async () => {
  const writes: string[] = [];
  const bytes = new TextEncoder().encode(
    text + text + text.replace("ok", "\u2605") + end,
  );
  const split = bytes.indexOf(0xe2) + 1;
  const engine = adapters(async () => ({
    status: 200,
    body: (async function* () {
      yield bytes.slice(0, split);
      expect(writes).toEqual(["okok"]);
      yield bytes.slice(split);
    })(),
  }));
  await configureTestEngines(engine);
  await engine.generate(job, new AbortController().signal, async (t) => {
    writes.push(t);
  });
  expect(writes).toEqual(["okok", "\u2605"]);
});
test("discovery limits include exact boundary and reject one extra byte", async () => {
  const { localDefaults } = await import("../src/desktop/desktop-policy");
  for (const n of [1024, 1025]) {
    const engine = adapters(
      async () => new Response('{"data":[{"id":"x"}]}'.padEnd(n)),
      { ...localDefaults, discoveryKiB: 1 },
    );
    await configureTestEngines(engine);
    expect((await engine.discover("lmstudio")).state).toBe(
      n === 1024 ? "ready" : "unavailable",
    );
  }
});
test("a slow local discovery can be cancelled even after headers", async () => {
  const { localDefaults } = await import("../src/desktop/desktop-policy");
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch() {
      return new Response(
        new ReadableStream({
          start(c) {
            c.enqueue(new TextEncoder().encode("{"));
          },
        }),
      );
    },
  });
  try {
    const a = adapters(undefined, { ...localDefaults, discoveryMs: 75 });
    await a.local.restore({
      load: async () => JSON.stringify([{ engine: "mlx", port: server.port }]),
      store: async () => {},
    });
    expect((await a.discover("mlx")).state).toBe("timeout");
  } finally {
    server.stop(true);
  }
});

test.each(engineNames)("discovers and streams through a %s rehearsal profile", async (name) => {
  const engine = name + "@rehearsal";
  const { server, model } = trenchcoat();
  try {
    const client = adapters(undefined,undefined,isolatedDecoder(join(import.meta.dir,"../dist",workerName)));
    await client.local.restore({
      load: async () => null,
      store: async () => {},
    });
    await client.local.update(engine, {
      engine,
      port: Number(server.url.port),
    });
    const discovered = await client.discover(engine);
    expect(discovered.models).toEqual([engine + "/" + model]);
    const pieces: string[] = [];
    const result = await client.generate(
      { ...job, model: discovered.models[0]! },
      new AbortController().signal,
      async (part) => {
        pieces.push(part);
      },
    );
    expect(result.reason).toBe("stop");
    expect(pieces.length).toBeGreaterThan(1);
    expect(pieces.join("")).toContain("trench coat");
    const completion:string[]=[];
    const textResult=await client.generate({ ...job, model:discovered.models[0]! },AbortSignal.timeout(5000),
      async part=>{completion.push(part)},undefined,"text");
    expect(textResult.reason).toBe("stop");
    expect(completion.join("")).toContain("trench coat");
    const buffered = await fetch(new URL("/v1/chat/completions", server.url), {
      method: "POST",
      body: JSON.stringify({ ...job, model, stream: false }),
    });
    expect(await buffered.json()).toMatchObject({
      choices: [{message: {content: pieces.join("")}, finish_reason: "stop"}],
    });
  } finally {
    server.stop(true);
  }
},15000);

test("the local engine dispatch accepts only the text generation contract", async () => {
  let calls = 0;
  const engine = await configureTestEngines(adapters(async () => {
    calls++;
    return new Response(end);
  }));
  for (const extra of [{tools:[]},{url:"https://example.invalid"},{messages:[{role:"user" as const,content:"hi", extra:true}]}]) {
    const invalid = {...job,...extra};
    await expect(engine.generate(invalid,new AbortController().signal,async()=>{})).rejects.toThrow();
  }
  expect(calls).toBe(0);
});

test("local transport allows only the three engine routes with their assigned methods", async () => {
  let calls = 0;
  const server = Bun.serve({hostname:"127.0.0.1",port:0,fetch(){calls++; return new Response(null,{status:404})}});
  try {
    for (const [method,path] of [["POST","/v1/models"],["GET","/v1/chat/completions"],["DELETE","/v1/completions"],["GET","/v1/models?download=1"],["GET","/admin"]]) {
      await expect(direct(server.url.origin+path,{method})).rejects.toThrow();
    }
    expect(calls).toBe(0);
  }finally{server.stop(true)}
});
