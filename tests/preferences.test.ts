import { CompactEncrypt } from "jose";
import { test, expect } from "bun:test";
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { preferences } from "../src/desktop/preferences";
import { saved, secret } from "../src/shared/protocol";
import { defaults } from "../src/shared/limits";
test("stale and interrupted preference saves cannot restore older permissions", async () => {
  const root = mkdtempSync(join(tmpdir(), "cue-settings-"));
  const dir = join(root,"choices");
  try {
    const pair = saved.parse({
      account: "user",
      platform: "app",
      token: secret(),
    });
    let locked = false;
    const store = preferences(dir, pair, {
      load: async () => null,
      store: async () => {
        if (locked) throw Error("locked");
      },
    });
    const choice = { models: ["ollama/sample"], limits: defaults, limit: 1024 };
    await store.write(choice);
    const file = join(dir, readdirSync(dir)[0]),
      old = readFileSync(file);
    const legacy = await new CompactEncrypt(Buffer.from(JSON.stringify({...choice,version:1,engineStartup:true})))
      .setProtectedHeader({alg:"dir",enc:"A256GCM"})
      .encrypt(Buffer.from(pair.preferenceKey!,"hex"));
    writeFileSync(file,legacy);
    expect(await store.read()).toEqual({...choice,version:1});
    await store.write(choice);
    expect(await store.read()).toEqual({...choice,version:1});
    writeFileSync(file, old);
    expect(await store.read()).toBeUndefined();
    locked = true;
    await expect(store.write(choice)).rejects.toThrow("locked");
    expect(await store.read()).toBeUndefined();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
