import { test, expect } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { jobAuthorization } from "./job-authorization";
import { fixture } from "./scripts/fixture";
import { chat, secret } from "./protocol";
test("desktop checks account, device, prompt, signature and replay across restarts", () => {
  const keys = fixture(),
    pair = {
      deviceId: crypto.randomUUID(),
      account: "alice",
      token: secret(),
      platform: "RoleCall",
    };
  const dir = mkdtempSync(join(tmpdir(), "cue-job-"));
  const open = () =>
    jobAuthorization(
      join(dir, "nonce.sqlite"),
      keys.trust.origin,
      keys.trust.generation,
      30,
    );
  let auth = open();
  const body = chat.parse({
    model: "ollama/test",
    messages: [{ role: "user", content: "Synthetic text" }],
  });
  const make = () => {
    const raw = JSON.stringify({
      ...body,
      model: pair.deviceId + "/" + body.model,
    });
    const headers = keys.headers(pair.account, "/v1/chat/completions", raw);
    return {
      raw,
      issued: headers["x-cue-issued"],
      nonce: headers["x-cue-nonce"],
      signature: headers.authorization,
    };
  };
  try {
    expect(auth.permits(pair, body)).toBe(false);
    expect(auth.permits(pair, body, { app: secret() })).toBe(false);
    expect(auth.permits({ ...pair, account: "bob" }, body, make())).toBe(false);
    expect(
      auth.permits({ ...pair, deviceId: crypto.randomUUID() }, body, make()),
    ).toBe(false);
    expect(
      auth.permits(
        pair,
        { ...body, messages: [{ role: "system", content: "Different" }] },
        make(),
      ),
    ).toBe(false);
    expect(
      auth.permits(pair, body, { ...make(), signature: "Cue invalid" }),
    ).toBe(false);
    const signed = make();
    expect(auth.permits(pair, body, signed)).toBe(true);
    auth.close();
    auth = open();
    expect(auth.permits(pair, body, signed)).toBe(false);
  } finally {
    auth.close();
    rmSync(dir, { recursive: true });
  }
});
