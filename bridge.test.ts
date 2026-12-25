import { chat } from "./protocol";
import { z } from "zod";
import { test, expect } from "bun:test";
import { gateway } from "./gateway";
import { desktop } from "./desktop";
import { adapters } from "./engine";
import { secret } from "./protocol";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
test("two accounts, local approval, stream, abort, revoke and restart", async () => {
  const tmp = mkdtempSync(join(tmpdir(), "bridge-"));
  const path = join(tmp, "test.sqlite"),
    auth = secret();
  let g = gateway(path, "RoleCall", auth);
  const desktops: Awaited<ReturnType<typeof desktop>>[] = [];
  let calls = 0,
    cancels = 0;
  const fixture = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(req) {
      if (req.url.endsWith("/models"))
        return Response.json({ data: [{ id: "fixture" }] });
      const b = chat.parse(await req.json());
      calls++;
      const line = 'data: {"choices":[{"delta":{"content":"hello"}}]}\n\n';
      if (b.messages[0].content === "wait") {
        req.signal.onabort = () => cancels++;
        return new Response(
          new ReadableStream({
            start(c) {
              c.enqueue(new TextEncoder().encode(line));
            },
          }),
        );
      }
      return new Response(
        line +
          'data: {"choices":[{"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
      );
    },
  });
  const engine = adapters(
    Object.assign(
      (input: Parameters<typeof fetch>[0], opts?: RequestInit) =>
        fetch(fixture.url.origin + new URL(String(input)).pathname, opts),
      { preconnect: fetch.preconnect },
    ),
  );
  const api = (
    account: string,
    path: string,
    b?: object,
    signal?: AbortSignal,
    token = auth,
  ) =>
    fetch(g.url + path, {
      method: b ? "POST" : "GET",
      headers: { authorization: "Bearer " + token, "x-account": account },
      body: JSON.stringify(b),
      signal,
    });
  async function enroll(account: string) {
    let locked = true;
    let value: string | null = null;
    const app = await desktop(
      g.url,
      {
        load: async () => value,
        store: async (v) => {
          if (locked) throw Error("locked");
          value = v;
        },
      },
      engine,
    );
    desktops.push(app);
    const url = new URL(app.url);
    const local = async (op: string, fields: object = {}) => {
      const r = await fetch(url.origin, {
        method: "POST",
        headers: {
          origin: url.origin,
          authorization: "Bearer " + url.hash.slice(1),
        },
        body: JSON.stringify({ op, ...fields }),
      });
      expect(r.status).toBe(op === "approve" && locked ? 400 : 200);
      return z.record(z.string(), z.unknown()).parse(await r.json());
    };
    expect((await fetch(url.origin, { method: "POST" })).status).toBe(403);
    const { code } = await local("pair");
    expect((await api(account, "/claim", { code })).status).toBe(200);
    expect((await api("other", "/claim", { code })).status).toBe(403);
    expect(await (await api(account, "/devices")).json()).toHaveLength(0);
    await local("approve", await local("pending"));
    expect(await (await api(account, "/devices")).json()).toHaveLength(0);
    locked = false;
    await local("approve", await local("pending"));
    expect((await local("scan")).models).toHaveLength(2);
    await local("start", { models: ["ollama/fixture"], limit: 2048 });
    for (let n = 0; n < 100; n++) {
      const { data } = z
        .object({ data: z.array(z.object({ id: z.string() })) })
        .parse(await (await api(account, "/v1/models")).json());
      if (data.length)
        return {
          model: data[0].id,
          local,
          token: JSON.parse(String(value)).token,
        };
      await Bun.sleep(20);
    }
    throw Error(JSON.stringify(await local("status")));
  }
  try {
    const a = await enroll("alice"),
      b = await enroll("bob");
    expect(
      (
        await api("alice", "/v1/chat/completions", {
          model: a.model,
          messages: [{ role: "user", content: "x".repeat(524288) }],
        })
      ).status,
    ).toBe(413);
    expect(a.model).not.toBe(b.model);
    const pathChat = "/v1/chat/completions";
    const body = {
      model: a.model,
      messages: [{ role: "user", content: "hi" }],
    };
    expect((await api("bob", pathChat, body)).status).toBe(403);
    expect(
      (await api("alice", pathChat, { ...body, url: "http://localhost" }))
        .status,
    ).toBe(400);
    expect(
      (await api("alice", pathChat, { ...body, max_tokens: 4096 })).status,
    ).toBe(400);
    expect(calls).toBe(0);
    const res = await api("alice", pathChat, body);
    expect(
      z
        .object({
          choices: z.array(
            z.object({ message: z.object({ content: z.string() }) }),
          ),
        })
        .parse(await res.json()).choices[0].message.content,
    ).toBe("hello");
    const stream = await api("alice", pathChat, { ...body, stream: true });
    expect(await stream.text()).toContain("data: [DONE]");
    const { api: scoped } = z
      .object({ api: z.string() })
      .parse(
        await (await api("alice", "/api-key", {}, undefined, a.token)).json(),
      );
    expect(
      (
        await api(
          "bob",
          pathChat,
          { ...body, model: b.model },
          undefined,
          scoped,
        )
      ).status,
    ).toBe(403);
    expect((await api("alice", pathChat, body, undefined, scoped)).status).toBe(
      200,
    );
    const fresh = await a.local("rotate");
    expect(fresh.api).not.toBe(scoped);
    expect((await api("alice", pathChat, body, undefined, scoped)).status).toBe(
      403,
    );
    expect(
      (
        await api("alice", pathChat, {
          ...body,
          model: a.model.replace("ollama", "lmstudio"),
        })
      ).status,
    ).toBe(503);
    for (const action of ["abort", "cancel", "revoke"]) {
      const c = new AbortController();
      const reader = (
        await api(
          "alice",
          pathChat,
          {
            ...body,
            stream: true,
            messages: [{ role: "user", content: "wait" }],
          },
          c.signal,
        )
      ).body!.getReader();
      expect(new TextDecoder().decode((await reader.read()).value)).toContain(
        "hello",
      );
      const before = cancels;
      expect((await api("alice", pathChat, body)).status).toBe(429);
      if (action === "abort") c.abort();
      else await a.local(action);
      for (let i = 0; i < 100 && before === cancels; i++) await Bun.sleep(10);
      expect(cancels).toBe(before + 1);
      expect(
        (await api("bob", pathChat, { ...body, model: b.model })).status,
      ).toBe(200);
    }
    expect((await api("alice", pathChat, body)).status).toBe(403);
    const revoke = (account: string) =>
      fetch(g.url + "/device", {
        method: "DELETE",
        headers: {
          authorization: "Bearer " + auth,
          "x-account": account,
          "x-device": b.model.slice(0, 36),
        },
      });
    expect((await revoke("alice")).status).toBe(403);
    desktops.forEach((d) => d.close());
    g.stop();
    g = gateway(path, "RoleCall", auth);
    expect(
      (await api("alice", "/v1/models", undefined, undefined, scoped)).status,
    ).toBe(403);
    expect(await (await api("bob", "/devices")).json()).toHaveLength(1);
    expect((await revoke("bob")).status).toBe(200);
    expect((await api("bob", "/api-key", {}, undefined, b.token)).status).toBe(
      403,
    );
  } finally {
    desktops.forEach((d) => d.close());
    fixture.stop(true);
    g.stop();
    rmSync(tmp, { recursive: true });
  }
}, 15000);
