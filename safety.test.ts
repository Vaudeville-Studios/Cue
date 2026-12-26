import { test, expect } from "bun:test";
import { gateway } from "./gateway";
import { fixture } from "./scripts/fixture";
import { secret } from "./protocol";
import { deviceKeys } from "./sealed";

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
      headers: { authorization: "Bearer " + token, "x-cue-version": "preview" },
      body: JSON.stringify(body),
    });
  const id = crypto.randomUUID(),
    pair = {
      id,
      name: "Private PC",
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
