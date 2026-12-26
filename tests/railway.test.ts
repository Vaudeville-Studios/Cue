import { revocationNotice } from "../src/relay/revocation";
import { cleanup } from "../scripts/cleanup";
import { test, expect } from "bun:test";
import { gateway, startRelay } from "../src/relay/gateway";
import { fixture } from "../scripts/fixture";

test("relay readiness is empty and does not grant API access", async () => {
  const g = gateway(":memory:", "RoleCall", fixture().trust);
  try {
    const health = await fetch(g.url + "/healthz");
    expect(health.status).toBe(200);
    expect(await health.text()).toBe("");
    expect(health.headers.get("cache-control")).toBe("no-store");
    expect((await fetch(g.url + "/v1/models")).status).toBe(401);
    expect((await fetch(g.url + "/healthz?x=1")).ok).toBe(false);
  } finally {
    g.stop();
  }
});

test("Railway rejects a missing volume, public mode, wrong origin or absent operator", () => {
  const { trust } = fixture();
  const env = {
    PORT: "8743",
    CUE_ORIGIN: trust.origin,
    CUE_GENERATION_PUBLIC: trust.generation,
    CUE_MANAGEMENT_PUBLIC: trust.management,
    CUE_OPERATIONS_PUBLIC: fixture().trust.management,
    RAILWAY_VOLUME_MOUNT_PATH: "/data",
    RAILWAY_PUBLIC_DOMAIN: new URL(trust.origin).hostname,
  };
  for (const change of [
    { RAILWAY_VOLUME_MOUNT_PATH: "" },
    { CUE_POLICY: '{"privateMode":false}' },
    { CUE_ORIGIN: trust.origin + "/cue" },
    { CUE_OPERATIONS_PUBLIC: "" },
  ])
    expect(() => startRelay({ ...env, ...change }, true)).toThrow(
      "Private relay configuration incomplete",
    );
});
test("cleanup uses a dedicated credential and requires a matching receipt", async () => {
  const site = "https://fixture.example.org";
  const env = { CUE_PAIRING_ORIGIN: site, CUE_CLEANUP_SECRET: "test" };
  const send = (removed: number) =>
    Object.assign(
      async (url: unknown, init?: RequestInit) => {
        expect(url).toBe(site + "/api/cron/cue-cleanup");
        expect(init?.redirect).toBe("error");
        expect(init?.method).toBe("POST");
        expect(new Headers(init?.headers).get("Authorization")).toBe(
          "Bearer test",
        );
        return Response.json({ removed, attempted: 1 });
      },
      { preconnect: fetch.preconnect },
    );
  await cleanup(env, send(1));
  await expect(cleanup(env, send(0))).rejects.toThrow(
    "Incomplete cleanup receipt",
  );
  await expect(cleanup({ CRON_SECRET: "other" }, send(1))).rejects.toThrow(
    "Missing cleanup credential",
  );
});

test("revocation sends only the exact alias and device to the configured cleanup route", async () => {
  const pin = { relay_alias: "1".repeat(64), device_id: crypto.randomUUID() };
  let calls = 0;
  const send = Object.assign(
    async (url: unknown, init?: RequestInit) => {
      calls++;
      expect(url).toBe("https://fixture.example.org/api/cron/cue-cleanup");
      expect(init?.method).toBe("POST");
      expect(init?.redirect).toBe("error");
      expect(init?.signal).toBeDefined();
      expect(new Headers(init?.headers).get("authorization")).toBe(
        "Bearer dedicated",
      );
      expect(JSON.parse(String(init?.body))).toEqual(pin);
      return new Response(null, { status: 204 });
    },
    { preconnect: fetch.preconnect },
  );
  const notify = revocationNotice(
    {
      CUE_PAIRING_ORIGIN: "https://fixture.example.org",
      CUE_REVOCATION_SECRET: "dedicated",
    },
    send,
  );
  await notify!(pin);
  expect(calls).toBe(1);
});
