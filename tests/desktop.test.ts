import { localDefaults } from "../src/desktop/desktop-policy";
import { z } from "zod";
import { configureTestEngines } from "./test-engines";
import { expect, test } from "bun:test";
import { desktop } from "../src/desktop/desktop";
import { adapters } from "./test-engines";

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
    const doc = await fetch(url.origin);
    const csp = doc.headers.get("content-security-policy")!;
    expect(csp).not.toContain("unsafe-inline");
    const nonce = /script-src 'nonce-([a-f0-9]+)'/.exec(csp)?.[1];
    expect(nonce).toBeTruthy();
    expect(await doc.text()).toContain(`<script nonce="${nonce}"`);
    const second = await fetch(url.origin);
    expect(second.headers.get("content-security-policy")).not.toBe(csp);
    await second.body?.cancel();
    const other = await fetch(url.origin + "/other", {
      method: "POST",
      headers: {
        origin: url.origin,
        authorization: "Bearer " + url.hash.slice(1),
      },
      body: JSON.stringify({ op: "status" }),
    });
    expect(other.status).toBe(403);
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
          return Response.json({ ...account, confirmed: true });
        case "/device":
          return Response.json({ revoked: true });
        default:
          return new Response(null, { status: 503 });
      }
    },
  });
  let app = await desktop(relay.url.origin, vault, adapters());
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
    app = await desktop(relay.url.origin, vault, adapters());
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
  const app = await desktop(
    relay.url.origin,
    {
      load: async () => stored,
      store: async (v) => {
        stored = v;
      },
    },
    adapters(),
  );
  const url = new URL(app.url);
  const revoke = (body: object = { op: "revoke" }) =>
    fetch(url.origin, {
      method: "POST",
      headers: {
        origin: url.origin,
        authorization: "Bearer " + url.hash.slice(1),
      },
      body: JSON.stringify(body),
    });
  try {
    expect(await (await revoke({ op: "status" })).json()).toMatchObject({
      unconfirmed: true,
      shared: [],
    });
    expect((await revoke({ op: "reset" })).ok).toBe(false);
    expect((await revoke({ op: "reset", confirm: "erase" })).ok).toBe(false);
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

test("status clears only confirmed remote revocations, including interrupted rotations", async () => {
  let response: () => Response | Promise<Response> = () =>
    Response.json({ bound: false });
  const relay = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(req) {
      if (new URL(req.url).pathname !== "/binding")
        return new Response(null, { status: 404 });
      return req.headers.get("authorization") === "Bearer " + "2".repeat(64)
        ? response()
        : Response.json({ bound: false });
    },
  });
  try {
    for (const [reply, keep] of [
      [
        async () => {
          await Bun.sleep(180);
          return Response.json({ bound: false });
        },
        true,
      ],
      [() => Response.json({ bound: false }, { status: 503 }), true],
      [() => Response.json({ bound: false, unexpected: true }), true],
      [() => Response.json({ bound: true }), true],
      [() => Response.json({ bound: false }), false],
    ] as const) {
      response = reply;
      let value: string | null = JSON.stringify({
        account: "alice",
        platform: "RoleCall",
        twoPhase: true,
        token: "1".repeat(64),
        nextToken: "2".repeat(64),
      });
      const engine = adapters();
      await configureTestEngines(engine);
      const app = await desktop(
        relay.url.origin,
        {
          load: async () => value,
          store: async (v) => {
            value = v;
          },
        },
        engine,
        { policy: { ...localDefaults, bindingMs: 100 } },
      );
      try {
        const url = new URL(app.url);
        const result = await fetch(url.origin, {
          method: "POST",
          headers: {
            origin: url.origin,
            authorization: "Bearer " + url.hash.slice(1),
          },
          body: JSON.stringify({ op: "status" }),
        });
        expect(result.ok).toBe(true);
        const data = await result.json();
        if (keep) expect(data).toMatchObject({ account: "alice" });
        else expect(data).not.toHaveProperty("account");
        expect(!!value).toBe(keep);
        expect(engine.local.list().length).toBe(2);
      } finally {
        app.close();
      }
    }
  } finally {
    relay.stop(true);
  }
}, 20000);

test("pause during a binding check prevents renewal and reconnect", async () => {
  const waiting = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const requests: string[] = [];
  const relay = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(req) {
      const path = new URL(req.url).pathname;
      requests.push(path);
      if (requests.length === 2) {
        waiting.resolve();
        await release.promise;
      }
      return Response.json(
        path === "/binding" ? { bound: true } : { renewed: true },
      );
    },
  });
  const engine = await configureTestEngines(
    adapters(
      Object.assign(async () => Response.json({ data: [{ id: "fixture" }] }), {
        preconnect: fetch.preconnect,
      }),
    ),
  );
  const app = await desktop(
    relay.url.origin,
    {
      load: async () =>
        JSON.stringify({
          account: "alice",
          platform: "RoleCall",
          twoPhase: true,
          token: "1".repeat(64),
        }),
      store: async () => {},
    },
    engine,
  );
  const url = new URL(app.url);
  const post = (body: object) =>
    fetch(url.origin, {
      method: "POST",
      headers: {
        origin: url.origin,
        authorization: "Bearer " + url.hash.slice(1),
      },
      body: JSON.stringify(body),
    });
  try {
    const scan = await post({ op: "scan" });
    const snapshot = z
      .object({
        pauseRevision: z.number(),
        limits: z.record(z.string(), z.number()),
      })
      .parse(await scan.json());
    const start = post({
      op: "start",
      models: ["ollama/fixture"],
      limit: 512,
      limits: snapshot.limits,
      pauseRevision: snapshot.pauseRevision,
    });
    await waiting.promise;
    app.pause();
    release.resolve();
    const result = await start;
    expect(requests).toEqual(["/binding", "/binding"]);
    expect(result.ok).toBe(false);
  } finally {
    release.resolve();
    app.close();
    relay.stop(true);
  }
});

test("device guard failure closes management and leaves quit available", async () => {
  const engine = adapters();
  const original = engine.device;
  const death = Promise.withResolvers<void>();
  engine.device = async (signal) => ({
    ...(await original(signal)),
    exited: death.promise,
  });
  let calls = 0;
  const relay = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch() {
      calls++;
      return Response.json({});
    },
  });
  const app = await desktop(
    relay.url.origin,
    { load: async () => null, store: async () => {} },
    engine,
  );
  try {
    const url = new URL(app.url);
    const post = (op: string) =>
      fetch(url.origin, {
        method: "POST",
        headers: {
          origin: url.origin,
          authorization: "Bearer " + url.hash.slice(1),
        },
        body: JSON.stringify({ op }),
      });
    death.resolve();
    expect(await (await post("status")).json()).toMatchObject({
      state: "Device isolation stopped. Restart Cue.",
      shared: [],
    });
    expect((await post("pair")).ok).toBe(false);
    expect(calls).toBe(0);
    expect((await post("quit")).ok).toBe(true);
  } finally {
    app.close();
    relay.stop(true);
  }
});

test("a duplicate desktop launch releases the device worker", async () => {
  const busy = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: () => new Response(),
  });
  const engine = adapters();
  const open = engine.device;
  let lifetime: AbortSignal | undefined;
  engine.device = async (signal) => {
    lifetime = signal;
    return open(signal);
  };
  try {
    const result = await desktop(
      "",
      { load: async () => null, store: async () => {} },
      engine,
      { port: busy.port },
    ).catch((error: unknown) => error);
    expect(result).toBeInstanceOf(Error);
    expect(lifetime?.aborted).toBe(true);
  } finally {
    busy.stop(true);
  }
});
