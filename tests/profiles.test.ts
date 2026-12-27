import { test, expect } from "bun:test";
import { adapters } from "../src/desktop/engine";
import { catalog, engineNames } from "../src/shared/catalog";
import { chat } from "../src/shared/protocol";
test("credential isolation and aggregation across configured engines", async () => {
  let stored: string | null = null;
  const vault = {
    load: async () => stored,
    store: async (s: string | null) => {
      stored = s;
    },
  };
  const calls: string[] = [];
  const names = [...engineNames, "ollama@second"];
  const fake = Object.assign(
    async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      const url = new URL(String(input)),
        name = names[Number(url.port) - 20000];
      expect(url.hostname).toBe("127.0.0.1");
      expect(init?.redirect).toBe("error");
      expect(new Headers(init?.headers).get("authorization")).toBe(
        "Bearer fake-" + name,
      );
      calls.push(name);
      if (url.pathname === "/v1/models")
        return Response.json({ data: [{ id: "same" }] });
      expect(url.pathname).toBe("/v1/chat/completions");
      expect(chat.parse(JSON.parse(String(init?.body))).model).toBe("same");
      return new Response(
        'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
      );
    },
    { preconnect: fetch.preconnect },
  );
  const a = adapters(fake);
  await a.local.restore(vault);
  expect(a.local.list()).toEqual([]);
  const port = catalog.ollama.port;
  if (!port) throw Error("Missing Ollama default port");
  await a.local.update("ollama", { engine: "ollama", port });
  const before = stored;
  await expect(
    a.local.update("mlx", { engine: "mlx", port }),
  ).rejects.toThrow();
  expect(stored).toBe(before);
  for (const [i, engine] of names.entries())
    await a.local.update(engine, {
      engine,
      port: 20000 + i,
      key: "fake-" + engine,
    });
  const b = adapters(fake);
  await b.local.restore(vault);
  expect(JSON.stringify(b.local.list())).not.toContain("fake-");
  for (const { name } of b.local.list()) {
    const { models } = await b.discover(name);
    expect(models).toEqual([name + "/same"]);
    await b.generate(
      chat.parse({
        model: models[0],
        messages: [{ role: "user", content: "hi" }],
      }),
      new AbortController().signal,
      async () => {},
    );
  }
  expect(calls).toEqual(names.flatMap((e) => [e, e]));
  await b.local.update("mlx");
  expect((await b.discover("mlx")).models).toEqual([]);
  expect(calls.length).toBe(names.length * 2);
});
