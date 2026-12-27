import {adapters} from "./test-engines";
import { defaults } from "../src/shared/limits";
import { admission, clientAddress } from "../src/relay/admission";
import { cueService } from "../src/desktop/service";
import { expect, test } from "bun:test";
import { gateway } from "../src/relay/gateway";
import { fixture } from "../scripts/fixture";
import { deviceKeys } from "../src/desktop/sealed";
import { secret } from "../src/shared/protocol";
import { management } from "../sdk/src/index";

async function localRelay() {
  const auth = fixture(),
    account = secret(),
    keys = await deviceKeys();
  const relay = gateway(":memory:", "RoleCall", auth.trust);
  const api = management(auth.options(auth.management, () => relay.url));
  const offer = () => ({
    id: crypto.randomUUID(),
    name: "Studio",
    twoPhase: true,
    publicKey: keys.publicKey,
  });
  const pair = (
    body: string | Uint8Array = JSON.stringify(offer()),
    headers: Record<string, string> = {},
  ) =>
    fetch(relay.url + "/pair", {
      method: "POST",
      headers: {
        authorization: "Bearer " + secret(),
        "x-cue-version": "test",
        "content-type": "application/json",
        ...headers,
      },
      body,
    });
  return { relay, api, account, pair, offer };
}
test("unfinished offers from one source are bounded and cancellation releases capacity", async () => {
  const { relay, api, account, pair } = await localRelay();
  try {
    const first = await pair();
    const { code } = (await first.json()) as { code: string };
    const claim = await api.claim(account, code);
    expect((await pair()).ok).toBe(true);
    expect((await pair()).ok).toBe(true);
    expect((await pair()).status).toBe(429);
    await api.revoke(account, claim.id);
    expect((await pair()).ok).toBe(true);
  } finally {
    relay.stop();
  }
});
test("invalid enrollment data never reserves a device", async () => {
  const { relay, pair, offer } = await localRelay();
  try {
    const valid = offer();
    expect(
      (await pair(JSON.stringify({ ...valid, publicKey: "invalid" }))).status,
    ).toBe(400);
    const bytes = Buffer.from(JSON.stringify(valid));
    bytes[bytes.indexOf("Studio")] = 255;
    expect((await pair(bytes)).status).toBe(400);
    expect(
      (await pair(JSON.stringify(valid), { "content-encoding": "gzip" }))
        .status,
    ).toBe(415);
    expect(
      (await pair(JSON.stringify(valid), { "content-type": "application/xml" }))
        .status,
    ).toBe(415);
    expect((await pair(JSON.stringify(valid))).ok).toBe(true);
  } finally {
    relay.stop();
  }
});

test("desktop rejects oversized and malformed pairing replies without storing credentials", async () => {
  const offer = JSON.stringify({ platform: "Fixture", code: "ABCD1234ABCD" });
  const bad = Buffer.from(offer);
  bad[bad.indexOf("Fixture")] = 255;
  const replies = [
    new Response(" ".repeat(4096) + offer),
    new Response(bad),
    new Response(offer),
  ];
  const relay = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(req) {
      if (req.method === "DELETE") return Response.json({ revoked: true });
      return replies.shift()!;
    },
  });
  let writes = 0;
  const service = await cueService(relay.url.origin, {
    load: async () => null,
    store: async () => {
      writes++;
    },
  },adapters());
  try {
    for(let i=0;i<2;i++){
      const rejection=await service.execute({op:"pair"}).catch((error:unknown)=>error);
      expect(rejection).toBeInstanceOf(Error);
    }
    expect(await service.execute({ op: "pair" })).toMatchObject({
      platform: "Fixture",
    });
    expect(writes).toBe(0);
  } finally {
    service.close();
    relay.stop(true);
  }
});

test("burst limits replenish on the clock without consuming recovery capacity", async () => {
  let now = 0;
  const gate = admission(6000, () => now);
  const request = () =>
    new Request("https://fixture.example.org/pair", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "content-length": "2",
        "x-real-ip": "192.0.2.5",
      },
      body: "{}",
    });
  const source = clientAddress(request(), "127.0.0.1", false);
  expect(source).toBe("127.0.0.1");
  expect(clientAddress(request(), "127.0.0.1", true)).toBe("192.0.2.5");
  const enter = (id: string) => gate(request(), "POST /pair", id, false, 4096);
  for (let i = 0; i < 5; i++) expect(await enter(source)).toBe("{}");
  expect(await enter(source)).toMatchObject({ status: 429 });
  for (let i = 0; i < 7; i++) expect(await enter("fixture-" + i)).toBe("{}");
  expect(await enter("fixture-8")).toMatchObject({ status: 429 });
  expect(await gate(request(), "POST /devices", source, true, 4096)).toBe("{}");
  now += 10000;
  expect(await enter(source)).toBe("{}");
});
test("the relay enforces the JSON byte boundary before allocating an offer", async () => {
  const { relay, offer, pair } = await localRelay();
  try {
    const body = JSON.stringify(offer());
    expect((await pair(body.padEnd(4097))).status).toBe(413);
    expect((await pair(body.padEnd(4096))).status).toBe(200);
  } finally {
    relay.stop();
  }
});

test("stored device keys must use the platform PEM format", async () => {
  const { relay, offer, pair } = await localRelay();
  try {
    const valid = offer();
    expect(
      (
        await pair(
          JSON.stringify({ ...valid, publicKey: "\n" + valid.publicKey }),
        )
      ).status,
    ).toBe(400);
    expect((await pair(JSON.stringify(valid))).ok).toBe(true);
  } finally {
    relay.stop();
  }
});
test("a small chat budget leaves room for the normal cleanup batch", async () => {
  const auth = fixture(),
    account = secret();
  const relay = gateway(":memory:", "RoleCall", auth.trust, 0, {
    limits: { ...defaults, requestKiB: 1 },
  });
  try {
    const body = JSON.stringify(
      Array.from({ length: 25 }, () => ({
        relay_alias: account,
        device_id: crypto.randomUUID(),
      })),
    );
    const response = await fetch(relay.url + "/bindings", {
      method: "POST",
      body,
      headers: auth.headers(account, "/bindings", body),
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(Array(25).fill(false));
  } finally {
    relay.stop();
  }
});
