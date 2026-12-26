import { test, expect } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { jobAuthorization, waitForIssue } from "../src/desktop/job-authorization";
import { fixture } from "../scripts/fixture";
import { chat, secret } from "../src/shared/protocol";
test("desktop checks account, device, prompt, signature and replay across restarts", async () => {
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
  const make = (issued?:number) => {
    const raw = JSON.stringify({
      ...body,
      model: pair.deviceId + "/" + body.model,
    });
    const headers = keys.headers(pair.account, "/v1/chat/completions", raw, undefined, issued);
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
    const future = make(Date.now()+1300);
    expect(auth.permits(pair,body,future)).toBe(false);
    await waitForIssue(future, Date.now()+5000, new AbortController().signal);
    expect(auth.permits(pair,body,future)).toBe(true);
    expect(auth.permits(pair,body,future)).toBe(false);
    const distant=make(Date.now()+60000);
    await waitForIssue(distant,Date.now()+70000,new AbortController().signal);
    expect(auth.permits(pair,body,distant)).toBe(false);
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
