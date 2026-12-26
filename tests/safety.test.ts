import { test, expect, setSystemTime } from "bun:test";
import { gateway } from "../src/relay/gateway";
import { management } from "../sdk/src/index";
import { fixture } from "../scripts/fixture";
import { hash, secret } from "../src/shared/protocol";
import { deviceKeys } from "../src/desktop/sealed";

import { Database } from "bun:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
test("private relay keeps only aliases, blocks app keys and separates Director authority", async () => {
  const auth = fixture(),
    ops = fixture(),
    account = secret(),
    token = secret();
  const dir = mkdtempSync(join(tmpdir(), "cue-private-")),
    file = join(dir, "test.sqlite");
  const trust = { ...auth.trust, operations: ops.trust.management };
  let g = gateway(file, "RoleCall", trust);
  const signed = (path: string, payload?: object, signer = auth.management) => {
    const body = payload ? JSON.stringify(payload) : undefined;
    return fetch(g.url + path, {
      method: body ? "POST" : "GET",
      body,
      headers: auth.headers(account, path, body, undefined, Date.now(), signer),
    });
  };
  const control = (data: object) => signed("/safety", data, ops.management);
  const post = (path: string, body: object) =>
    fetch(g.url + path, {
      method: "POST",
      headers: { "content-type":"application/json", authorization: "Bearer " + token, "x-cue-version": "preview" },
      body: JSON.stringify(body),
    });
  const id = crypto.randomUUID(),
    pair = {
      id,
      name: "Private PC",
      twoPhase: true,
      publicKey: (await deviceKeys()).publicKey,
    };
  const settings = { pairing: false, generation: false, blockedVersions: [] };
  try {
    expect((await signed("/safety", { op: "status" })).status).toBe(401);
    expect(
      (await signed("/safety", { op: "status" }, auth.generation)).status,
    ).toBe(401);
    expect((await post("/pair", pair)).status).toBe(503);
    expect(
      (await signed("/v1/chat/completions", {}, auth.generation)).status,
    ).toBe(503);
    expect(
      (
        await control({
          op: "configure",
          settings: { ...settings, pairing: true, generation: true },
        })
      ).ok,
    ).toBe(true);
    const { code } = (await (await post("/pair", pair)).json()) as {
      code: string;
    };
    expect(await (await signed("/claim", { code })).json()).toMatchObject({
      name: "Studio " + id.slice(0, 8).toUpperCase(),
    });
    const approve = () => post("/approve", { account, platform: "RoleCall" });
    expect((await approve()).status).toBe(403);
    expect(await (await signed("/devices")).json()).toEqual([]);
    const confirm = { id, publicKey: pair.publicKey };
    expect(
      (await signed("/confirm", { ...confirm, id: crypto.randomUUID() })).ok,
    ).toBe(false);
    expect((await approve()).status).toBe(403);
    expect(
      (await signed("/confirm", { ...confirm, publicKey: "other" })).status,
    ).toBe(403);
    expect((await signed("/confirm", confirm, auth.generation)).status).toBe(
      401,
    );
    expect((await approve()).status).toBe(403);
    expect((await signed("/confirm", confirm)).ok).toBe(true);
    expect((await signed("/confirm", confirm)).status).toBe(403);
    expect(
      (await post("/approve", { account: secret(), platform: "RoleCall" }))
        .status,
    ).toBe(403);
    expect(await (await signed("/devices")).json()).toEqual([]);
    expect((await post("/approve", { account, platform: "RoleCall" })).ok).toBe(
      true,
    );
    expect((await post("/api-key", { digest: secret() })).status).toBe(403);
    const db = new Database(file, { readonly: true });
    try {
      const snapshot = JSON.stringify(db.query("select * from devices").all());
      expect(snapshot).not.toContain(pair.name);
      expect(snapshot).not.toContain(token);
      expect(snapshot).not.toContain(pair.publicKey);
    } finally {
      db.close();
    }
    const pins = [{ relay_alias: account, device_id: id }];
    expect(await (await signed("/bindings", pins)).json()).toEqual([true]);
    expect((await signed("/devices", { revokeAll: true })).ok).toBe(true);
    expect(await (await signed("/devices")).json()).toEqual([]);
    expect(await (await signed("/bindings", pins)).json()).toEqual([false]);
    const next = (await (await post("/pair", pair)).json()) as { code: string };
    expect((await signed("/claim", { code: next.code })).ok).toBe(true);
    expect((await signed("/confirm", confirm)).ok).toBe(true);
    expect((await signed("/devices", { revokeAll: true })).ok).toBe(true);
    expect((await approve()).status).toBe(403);
    expect(await (await signed("/devices")).json()).toEqual([]);
    expect((await control({ op: "configure", settings })).ok).toBe(true);
    g.stop();
    g = gateway(file, "RoleCall", trust);
    expect((await post("/pair", pair)).status).toBe(503);
    expect(
      (await signed("/v1/chat/completions", {}, auth.generation)).status,
    ).toBe(503);
    expect(
      (
        await control({
          op: "configure",
          settings: {
            pairing: true,
            generation: true,
            blockedVersions: ["preview"],
          },
        })
      ).ok,
    ).toBe(true);
    expect((await post("/pair", pair)).status).toBe(403);
    expect((await control({ op: "suspend", account, blocked: true })).ok).toBe(
      true,
    );
    expect((await signed("/v1/models")).status).toBe(403);
    expect((await control({ op: "suspend", account, blocked: false })).ok).toBe(
      true,
    );
    expect((await signed("/v1/models")).ok).toBe(true);
  } finally {
    g.stop();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("an old device survives migration for revocation only", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cue-upgrade-"));
  const file = join(dir, "test.sqlite");
  const token = secret(),
    id = crypto.randomUUID();
  const old = new Database(file);
  old.run(
    "CREATE TABLE devices(id TEXT PRIMARY KEY,name TEXT,account TEXT,token TEXT UNIQUE,api TEXT UNIQUE,platform TEXT)",
  );
  old.run("INSERT INTO devices VALUES(?,?,?,?,NULL,?)", [
    id,
    "Studio",
    secret(),
    hash(token),
    "RoleCall",
  ]);
  old.close();
  const g = gateway(file, "RoleCall", fixture().trust);
  try {
    const headers = {
      "content-type":"application/json", authorization: "Bearer " + token,
      "x-cue-version": "test",
    };
    expect((await fetch(g.url + "/connect", { headers })).status).toBe(403);
    expect(
      (
        await fetch(g.url + "/renew", {
          method: "POST",
          headers,
          body: JSON.stringify({ digest: secret() }),
        })
      ).status,
    ).toBe(403);
    expect(
      (await fetch(g.url + "/device", { method: "DELETE", headers })).ok,
    ).toBe(true);
    expect(await (await fetch(g.url + "/binding", { headers })).json()).toEqual(
      { bound: false },
    );
  } finally {
    g.stop();
    rmSync(dir, { recursive: true, force: true });
  }
});

for (const ending of ["withdraw", "private withdrawal", "expiry", "restart"])
  test("incomplete approval is invalid after " + ending, async () => {
    const auth = fixture(),
      account = secret(),
      token = secret();
    const settings = { privateMode: ending !== "withdraw" };
    let g = gateway(":memory:", "RoleCall", auth.trust, 0, settings);
    const api = management(auth.options(auth.management, () => g.url));
    const post = (path: string, body: object) =>
      fetch(g.url + path, {
        method: "POST",
        headers: {
          "content-type":"application/json", authorization: "Bearer " + token,
          "x-cue-version": "test",
        },
        body: JSON.stringify(body),
      });
    try {
      const { code } = (await (
        await post("/pair", {
          twoPhase: true,
          id: crypto.randomUUID(),
          name: "Test",
          publicKey: (await deviceKeys()).publicKey,
        })
      ).json()) as { code: string };
      const claim = await api.claim(account, code);
      await api.confirm(account, claim.id, claim.publicKey);
      if (ending === "expiry") setSystemTime(new Date(Date.now() + 3600000));
      else if (ending === "restart") {
        g.stop();
        g = gateway(":memory:", "RoleCall", auth.trust, 0, settings);
      } else await api.revoke(account, claim.id);
      expect(
        (await post("/approve", { account, platform: "RoleCall" })).status,
      ).toBe(403);
      expect(await api.devices(account)).toEqual([]);
    } finally {
      setSystemTime();
      g.stop();
    }
  });
