import { testWorkers } from "./test-engines";
import { test, expect } from "bun:test";
import { connect } from "../src/desktop/connection";
import { secret } from "../src/shared/protocol";

test("desktop independently checks inventory, deadlines, output cap, session and replay", async () => {
  const pair = { platform: "Example", account: "alice", token: secret() };
  const session = crypto.randomUUID();
  const body = {
    model: "lmstudio/text",
    max_tokens: 12,
    stream: true,
    messages: [{ role: "user", content: "hi" }],
  };
  const request = {
    op: "generate_text",
    session,
    id: crypto.randomUUID(),
    deadline: Date.now() + 10000,
    body,
  };
  const calls: string[] = [];
  const responses: string[] = [];
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(req, s) {
      if (!s.upgrade(req)) return new Response(null, { status: 400 });
    },
    websocket: {
      open(ws) {
        ws.send(
          JSON.stringify({
            op: "hello",
            session,
            v: 1,
            account: pair.account,
            platform: pair.platform,
          }),
        );
      },
      message(ws, data) {
        const op = JSON.parse(String(data)).op;
        responses.push(op);
        if (op === "inventory") {
          for (const patch of [
            { body: { ...body, model: "ollama/text" } },
            { body: { ...body, max_tokens: 13 } },
            { deadline: 1 },
          ])
            ws.send(
              JSON.stringify({ ...request, id: crypto.randomUUID(), ...patch }),
            );
          ws.send(JSON.stringify(request));
        }
        if (op === "done") ws.send(JSON.stringify(request));
      },
    },
  });
  const connection = connect(
    server.url.origin,
    pair,
    [body.model],
    12,
    {
      relay: testWorkers.relay,
      generate: async (b) => {
        calls.push(b.model);
        return { reason: "stop", usage: undefined };
      },
    },
    (s) => responses.push(s),
    () => {},
  );
  try {
    for (
      let i = 0;
      i < 300 && !responses.some((r) => r.startsWith("Offline"));
      i++
    )
      await Bun.sleep(10);
    expect(calls).toEqual([body.model]);
    expect(responses.filter((r) => r === "error")).toHaveLength(3);
    expect(responses.at(-1)).toContain("Offline");
  } finally {
    connection.close();
    server.stop(true);
  }
});

test("an idle relay worker exit immediately stops the session", async () => {
  const pair = { account: "alice", platform: "Example", token: secret() };
  const session = crypto.randomUUID();
  let exit!: () => void;
  const exited = new Promise<void>((resolve) => {
    exit = resolve;
  });
  const states: string[] = [];
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(req, s) {
      if (!s.upgrade(req)) return new Response(null, { status: 400 });
    },
    websocket: {
      open(ws) {
        ws.send(
          JSON.stringify({
            op: "hello",
            session,
            v: 1,
            account: pair.account,
            platform: pair.platform,
          }),
        );
      },
      message() {
        exit();
      },
    },
  });
  const connection = connect(
    server.url.origin,
    pair,
    ["lmstudio/test"],
    12,
    {
      relay: async (signal) => ({
        ...(await testWorkers.relay(signal)),
        exited,
      }),
      generate: async () => {
        throw Error();
      },
    },
    (state) => states.push(state),
    () => {},
  );
  try {
    await exited;
    await Bun.sleep(50);
    expect(states).toContain("Online");
    expect(states.at(-1)).toContain("isolation failed");
  } finally {
    connection.close();
    server.stop(true);
  }
});

test("no sharing socket opens until the OS worker accepts the grant", async () => {
  let calls = 0;
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch() {
      calls++;
      return new Response(null, { status: 400 });
    },
  });
  const failed = Promise.withResolvers<void>();
  const connection = connect(
    server.url.origin,
    { account: "alice", platform: "Example", token: secret() },
    ["ollama/test"],
    64,
    {
      relay: async () => {
        await Bun.sleep(100);
        throw Error("fixture worker unavailable");
      },
      generate: async () => {
        throw Error("Unexpected generation");
      },
    },
    (state) => {
      if (state.includes("isolation failed")) failed.resolve();
    },
    () => {},
  );
  try {
    await failed.promise;
    expect(calls).toBe(0);
  } finally {
    connection.close();
    server.stop(true);
  }
});

test("a binding check failure cannot reopen the sharing socket", async () => {
  let sockets = 0;
  const tried = Promise.withResolvers<void>();
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(req, s) {
      if (!s.upgrade(req)) return new Response(null, { status: 400 });
    },
    websocket: {
      open(ws) {
        sockets++;
        ws.close();
      },
      message() {},
    },
  });
  const connection = connect(
    server.url.origin,
    { account: "fixture", platform: "Cue", token: secret() },
    ["ollama/test"],
    128,
    {
      relay: testWorkers.relay,
      generate: async () => {
        throw Error();
      },
    },
    () => {},
    () => {},
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    [],
    async () => {
      tried.resolve();
      throw Error("No binding response");
    },
  );
  try {
    await tried.promise;
    await Bun.sleep(700);
    expect(sockets).toBe(1);
  } finally {
    connection.close();
    server.stop(true);
  }
});
