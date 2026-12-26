import { configureTestEngines } from "./test-engines";
import { expect, test } from "bun:test";
import { desktop } from "../src/desktop/desktop";
import { adapters } from "../src/desktop/engine";

test("discovery offers each local model once and never offers cloud aliases", async () => {
  const engine = adapters(
    Object.assign(
      async () =>
        Response.json({
          data: [{ id: "text" }, { id: "text" }, { id: "remote:cloud" }],
        }),
      { preconnect: fetch.preconnect },
    ),
  );
  await configureTestEngines(engine);
  const app = await desktop(
    "",
    {
      load: async () => null,
      store: async () => {
        throw Error("Unexpected write");
      },
    },
    engine,
  );
  try {
    const url = new URL(app.url);
    const webview = (headers: Record<string, string>) =>
      fetch(url.origin, {
        method: "POST",
        headers: {
          authorization: "Bearer " + url.hash.slice(1),
          referer: url.origin + "/",
          "sec-fetch-site": "same-origin",
          ...headers,
        },
        body: JSON.stringify({ op: "status" }),
      });
    const invalidHeaders: Record<string, string>[] = [
      { origin: "null" },
      { referer: "https://example.org/" },
      { "sec-fetch-site": "cross-site" },
      { authorization: "Bearer invalid" },
    ];
    for (const invalid of invalidHeaders)
      expect((await webview(invalid)).status).toBe(403);
    expect((await webview({})).status).toBe(200);
    const response = await fetch(url.origin, {
      method: "POST",
      headers: {
        origin: url.origin,
        authorization: "Bearer " + url.hash.slice(1),
      },
      body: JSON.stringify({ op: "scan" }),
    });
    expect(await response.json()).toMatchObject({
      models: ["lmstudio/text", "ollama/text"],
    });
  } finally {
    app.close();
  }
});

test("an interrupted approval remains revocable after restart without enabling inference", async () => {
  const account = { account: "example", platform: "Test" };
  let value: string | null = null;
  const vault = {
    load: async () => value,
    store: async (next: string | null) => {
      value = next;
    },
  };
  const relay = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(req) {
      switch (new URL(req.url).pathname) {
        case "/pair":
          return Response.json({
            platform: account.platform,
            code: "ABCDEF123456",
          });
        case "/pending":
          return Response.json({...account,confirmed:true});
        case "/device":
          return Response.json({ revoked: true });
        default:
          return new Response(null, { status: 503 });
      }
    },
  });
  let app = await desktop(relay.url.origin, vault);
  async function post(op: string, body: object = {}) {
    const url = new URL(app.url);
    return fetch(url.origin, {
      method: "POST",
      headers: {
        origin: url.origin,
        authorization: "Bearer " + url.hash.slice(1),
      },
      body: JSON.stringify({ op, ...body }),
    });
  }
  try {
    expect((await post("pair")).ok).toBe(true);
    expect(await (await post("status")).json()).toMatchObject({
      name: expect.stringMatching(/^Studio [A-F0-9]{8}$/),
    });
    expect((await post("approve", account)).status).toBe(400);
    const pending = await (await post("pending")).json();
    expect((await post("approve", pending as object)).status).toBe(400);
    app.close();
    app = await desktop(relay.url.origin, vault);
    expect(await (await post("status")).json()).toMatchObject({
      unconfirmed: true,
      shared: [],
    });
    expect((await post("rotate")).status).toBe(400);
    expect((await post("revoke")).ok).toBe(true);
    expect(value).toBeNull();
  } finally {
    app.close();
    relay.stop(true);
  }
});

test("retains both credentials until the staged revocation receipt is valid", async () => {
  let stored: string | null = JSON.stringify({
    token: "1".repeat(64),
    nextToken: "2".repeat(64),
    account: "alice",
    platform: "RoleCall",
  });
  let accept = false;
  const relay = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(req) {
      return Response.json({
        revoked:
          accept ||
          req.headers.get("authorization") === "Bearer " + "1".repeat(64),
      });
    },
  });
  const app = await desktop(relay.url.origin, {
    load: async () => stored,
    store: async (v) => {
      stored = v;
    },
  });
  const url = new URL(app.url);
  const revoke = (body:object={op:"revoke"}) =>
    fetch(url.origin, {
      method: "POST",
      headers: {
        origin: url.origin,
        authorization: "Bearer " + url.hash.slice(1),
      },
      body: JSON.stringify(body),
    });
  try {
    expect(await (await revoke({op:"status"})).json()).toMatchObject({unconfirmed:true,shared:[]});
    expect((await revoke({op:"reset"})).ok).toBe(false);
    expect((await revoke({op:"reset",confirm:"erase"})).ok).toBe(false);
    expect(stored).not.toBeNull();
    expect((await revoke()).ok).toBe(false);
    expect(stored).not.toBeNull();
    accept = true;
    expect((await revoke()).ok).toBe(true);
    expect(stored).toBeNull();
  } finally {
    app.close();
    relay.stop(true);
  }
});
