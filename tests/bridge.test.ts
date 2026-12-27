import { configureTestEngines } from "./test-engines";
import { direct } from "../src/desktop/loopback";
import { generateKeyPairSync } from "node:crypto";
import {
  openLabels,
  openInventory,
  management,
  generation,
  type Generation,
} from "../sdk/src/index";
import { defaults } from "../src/shared/limits";
import { trenchcoat } from "../scripts/trenchcoat";
import { z } from "zod";
import { test, expect } from "bun:test";
import { gateway } from "../src/relay/gateway";
import { desktop } from "../src/desktop/desktop";
import { adapters } from "../src/desktop/engine";
import { fixture as signingFixture, relayApi } from "../scripts/fixture";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
test(
  "two accounts, local approval, stream, abort, revoke and restart",
  () => exercise(false),
  15000,
);
test(
  "private inventory, isolation and revocation during a stream",
  () => exercise(true),
  15000,
);
async function exercise(privateMode: boolean) {
  const keys = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const tmp = mkdtempSync(join(tmpdir(), "bridge-"));
  const path = join(tmp, "test.sqlite"),
    auth = signingFixture();
  const settings = { privateMode, limits: { ...defaults, parallel: 2 } };
  const notices:{relay_alias:string;device_id:string}[]=[];
  let g = gateway(path, "RoleCall", auth.trust, 0, settings,"127.0.0.1",async pin=>{
    notices.push(pin);
    throw Error("RoleCall offline");
  });
  const pins = new Map<string, string>();
  const admin = management(auth.options(auth.management, () => g.url)),
    worker = generation({
      ...auth.options(auth.generation, () => g.url),
      pinnedKey: async (_, id) => pins.get(id)!,
    });
  const desktops: Awaited<ReturnType<typeof desktop>>[] = [];
  const { server: fixture, counts } = trenchcoat(false);
  const engine = adapters((url, init) =>
    direct(fixture.url.origin + new URL(url).pathname, init),
  );
  await configureTestEngines(engine);
  const api = relayApi(auth,()=>g.url);
  async function enroll(account: string, existing = 0) {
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
      {
        inventoryPin: privateMode
          ? keys.publicKey
              .export({ type: "spki", format: "der" })
              .toString("base64")
          : undefined,
        generationKey: auth.trust.generation,
        signingOrigin: auth.trust.origin,
      },
    );
    desktops.push(app);
    const url = new URL(app.url);
    const local = async (op: string, fields: object = {}, expected = 200) => {
      const r = await fetch(url.origin, {
        method: "POST",
        headers: {
          origin: url.origin,
          authorization: "Bearer " + url.hash.slice(1),
        },
        body: JSON.stringify({ op, ...fields }),
      });
      expect(r.status).toBe(op === "approve" && locked ? 400 : expected);
      return z.record(z.string(), z.unknown()).parse(await r.json());
    };
    expect((await fetch(url.origin, { method: "POST" })).status).toBe(403);
    const { code } = await local("pair");
    const { id, publicKey } = await admin.claim(
      account,
      z.string().parse(code),
    );
    pins.set(id, publicKey);
    expect(z.uuid().safeParse(id).success).toBe(true);
    expect(
      (await api(privateMode ? "f".repeat(64) : "other", "/claim", { code }))
        .status,
    ).toBe(403);
    expect(await (await api(account, "/devices")).json()).toHaveLength(
      existing,
    );
    const waiting = await local("pending");
    expect(waiting.confirmed).toBe(false);
    await local("approve", {...waiting,confirmed:true},400);
    expect(value).toBeNull();
    await admin.confirm(account,id,publicKey);
    await local("approve", await local("pending"));
    expect(await (await api(account, "/devices")).json()).toHaveLength(
      existing,
    );
    locked = false;
    await local(
      "approve",
      { account: "unconfirmed", platform: "RoleCall" },
      400,
    );
    expect(value).toBeNull();
    expect((await local("status")).account).toBeUndefined();
    await local("approve", await local("pending"));
    expect((await local("scan")).models).toHaveLength(2);
    if (privateMode) {
      await local("rename", { nickname: "x".repeat(33) }, 400);
      expect((await local("rename", { nickname: "Writing PC" })).nickname).toBe(
        "Writing PC",
      );
    }
    const revision = (await local("status")).pauseRevision;
    app.pause();
    await local(
      "start",
      {
        pauseRevision: revision,
        models: ["ollama/fixture"],
        limit: 2048,
        limits: defaults,
      },
      400,
    );
    await local("start", {
      pauseRevision: (await local("status")).pauseRevision,
      models:
        account === "bob"
          ? ["ollama/fixture", "lmstudio/fixture"]
          : ["ollama/fixture"],
      limit: 2048,
      limits: {
        ...defaults,
        queued: account === "alice" ? 0 : 2,
        parallel: account === "alice" ? 2 : 1,
      },
    });
    for (let n = 0; n < 100; n++) {
      const { data } = z
        .object({ data: z.array(z.object({ id: z.string() })) })
        .parse(await (await api(account, "/v1/models")).json());
      const own = data.find((item) => item.id.startsWith(id + "/"));
      if (own)
        return {
          model: own.id,
          local,
          token: JSON.parse(String(value)).token,
        };
      await Bun.sleep(20);
    }
    throw Error(JSON.stringify(await local("status")));
  }
  try {
    if (privateMode) {
      const owner = "a".repeat(64),
        other = "b".repeat(64);
      const { model, local } = await enroll(owner);
      const second = await enroll(other);
      const settings = {
        models: ["ollama/fixture"],
        limits: defaults,
        limit: 512,
        pauseRevision: (await second.local("status")).pauseRevision,
      };
      await second.local("start", {...settings,textModels:["lmstudio/fixture"]},400);
      await second.local("start", {...settings,textModels:settings.models});
      for(let i=0;i<100;i++){
        const [row]=await admin.models(other);
        if(row && row.id!==second.model)break;
        await Bun.sleep(20);
      }
      const [text]=await admin.models(other);
      expect(text.id).not.toBe(second.model);
      const [textDevice]=await admin.devices(other);
      const inventory=await openInventory(textDevice.id,textDevice.labels!,
        keys.privateKey.export({type:"pkcs8",format:"der"}).toString("base64"),pins.get(textDevice.id)!);
      expect(inventory.textRoutes).toEqual([text.id.slice(37)]);
      const messages=[{role:"user" as const,content:"test"}];
      await expect(worker.complete(other,{model:second.model,messages,max_tokens:512})).rejects.toMatchObject({status:503});
      expect((await worker.complete(other,{model:text.id,messages,max_tokens:512})).choices[0].message.content).toBe("hello");
      const [device] = await admin.devices(owner);
      expect(model).toContain("/private/");
      expect(JSON.stringify(device)).not.toContain("fixture");
      expect(JSON.stringify(device)).not.toContain("Writing PC");
      const args = [
        device.id,
        device.labels!,
        keys.privateKey
          .export({ type: "pkcs8", format: "der" })
          .toString("base64"),
        pins.get(device.id)!,
      ] as const;
      expect((await openInventory(...args)).nickname).toBe("Writing PC");
      const labels = await openLabels(...args);
      expect(Object.values(labels)).toEqual(["ollama/fixture"]);
      const request: Generation = {
        model,
        messages: [{ role: "user", content: "wait" }],
      };
      await expect(worker.complete(other, request)).rejects.toMatchObject({
        status: 403,
      });
      const stream = worker.stream(owner, request)[Symbol.asyncIterator]();
      expect((await stream.next()).value.choices[0].delta.content).toBe(
        "hello",
      );
      await admin.revoke(owner, device.id);
      await expect(stream.next()).rejects.toThrow();
      expect(await admin.models(owner)).toEqual([]);
      expect(await admin.models(other)).toHaveLength(1);
      expect(notices).toEqual([]);
      for (let i = 0; i < 60 && (await local("status")).account; i++) await Bun.sleep(25);
      expect((await local("status")).account).toBeUndefined();
      expect((await second.local("status")).account).toBe(other);
      await second.local("revoke");
      expect(await admin.devices(other)).toEqual([]);
      expect(notices).toEqual([{relay_alias:other,device_id:textDevice.id}]);
      return;
    }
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
    expect(
      (await admin.models("bob"))
        .map((row) => row.id.split("/").slice(1).join("/"))
        .sort(),
    ).toEqual(["lmstudio/fixture", "ollama/fixture"]);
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
    expect(counts.calls).toBe(0);
    const job: Generation = {
      model: a.model,
      messages: [{ role: "user", content: "hi" }],
    };
    expect((await admin.models("alice")).map((m) => m.id)).toEqual([a.model]);
    expect((await admin.devices("alice"))[0].online).toBe(true);
    expect(
      (await worker.complete("alice", job)).choices[0].message.content,
    ).toBe("hello");
    const deltas = [];
    for await (const frame of worker.stream("alice", job))
      deltas.push(frame.choices[0]?.delta.content);
    expect(deltas).toEqual(["hello", undefined]);
    await expect(worker.complete("bob", job)).rejects.toMatchObject({
      status: 403,
    });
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
    const hold = new AbortController();
    const startWait = async (signal?: AbortSignal) =>
      api(
        "bob",
        pathChat,
        {
          ...body,
          model: b.model,
          stream: true,
          messages: [{ role: "user", content: "wait" }],
        },
        signal,
      );
    const first = await startWait(hold.signal);
    await first.body!.getReader().read();
    const middle = new AbortController();
    const queued = await startWait(middle.signal);
    const last = await api("bob", pathChat, {
      ...body,
      model: b.model,
      stream: true,
    });
    expect((await b.local("status")).counts).toEqual({ active: 1, waiting: 2 });
    expect((await startWait()).status).toBe(429);
    middle.abort();
    await queued.body?.cancel().catch(() => {});
    hold.abort();
    expect(await last.text()).toContain("[DONE]");
    const stream = await api("alice", pathChat, { ...body, stream: true });
    expect(await stream.text()).toContain("data: [DONE]");
    const { api: scoped } = z
      .object({ api: z.string() })
      .parse(await a.local("rotate"));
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
    expect(
      (await api("alice", pathChat, body, undefined, String(fresh.api))).status,
    ).toBe(200);
    await a.local("disableKey");
    expect(
      (await api("alice", pathChat, body, undefined, String(fresh.api))).status,
    ).toBe(403);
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
      const before = counts.cancels;
      const second = new AbortController();
      const secondReader = (
        await api(
          "alice",
          pathChat,
          {
            ...body,
            stream: true,
            messages: [{ role: "user", content: "wait" }],
          },
          second.signal,
        )
      ).body!.getReader();
      expect(
        new TextDecoder().decode((await secondReader.read()).value),
      ).toContain("hello");
      expect((await api("alice", pathChat, body)).status).toBe(429);
      second.abort();
      for (let n = 0; n < 100 && counts.cancels === before; n++)
        await Bun.sleep(10);
      expect(counts.cancels).toBe(before + 1);
      if (action === "abort") c.abort();
      else await a.local(action);
      for (let i = 0; i < 100 && before + 1 === counts.cancels; i++)
        await Bun.sleep(10);
      expect(counts.cancels).toBe(before + 2);
      expect(
        (await api("bob", pathChat, { ...body, model: b.model })).status,
      ).toBe(200);
    }
    expect((await api("alice", pathChat, body)).status).toBe(403);
    const sibling = await enroll("bob", 1);
    expect(await admin.devices("bob")).toHaveLength(2);
    expect(await admin.devices("alice")).toHaveLength(0);
    await admin.revoke("bob", sibling.model.split("/")[0]);
    expect(
      (await api("bob", pathChat, { ...body, model: sibling.model })).status,
    ).toBe(403);
    expect(
      (await worker.complete("bob", { ...job, model: b.model })).choices[0]
        .message.content,
    ).toBe("hello");
    const revoke = (account: string) =>
      fetch(g.url + "/device", {
        method: "DELETE",
        headers: auth.headers(
          account,
          "/device",
          undefined,
          b.model.slice(0, 36),
        ),
      });
    expect((await revoke("alice")).status).toBe(403);
    const headers = auth.headers("bob", "/devices");
    const inventory = (h: Record<string, string>) =>
      fetch(g.url + "/devices", { headers: h });
    expect((await inventory({ ...headers, "x-account": "alice" })).status).toBe(
      401,
    );
    expect(
      (
        await inventory(
          auth.headers(
            "bob",
            "/devices",
            undefined,
            undefined,
            Date.now() - 60000,
          ),
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await inventory(
          auth.headers(
            "bob",
            "/devices",
            undefined,
            undefined,
            Date.now(),
            auth.generation,
          ),
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await fetch(g.url + "/claim", {
          method: "POST",
          headers: auth.headers("bob", "/claim", "{}"),
          body: '{"code":"123456789ABC"}',
        })
      ).status,
    ).toBe(401);
    expect((await inventory(headers)).status).toBe(200);
    desktops.forEach((d) => d.close());
    g.stop();
    g = gateway(path, "RoleCall", auth.trust, 0, settings);
    expect((await inventory(headers)).status).toBe(401);
    expect(
      (await api("alice", "/v1/models", undefined, undefined, scoped)).status,
    ).toBe(403);
    expect(await (await api("bob", "/devices")).json()).toHaveLength(1);
    expect(await admin.revoke("bob", b.model.split("/")[0])).toEqual({
      revoked: true,
    });
    expect((await api("bob", "/api-key", {}, undefined, b.token)).status).toBe(
      403,
    );
  } finally {
    desktops.forEach((d) => d.close());
    fixture.stop(true);
    g.stop();
    rmSync(tmp, { recursive: true });
  }
}
