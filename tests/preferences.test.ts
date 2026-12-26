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
  const dir = mkdtempSync(join(tmpdir(), "cue-settings-"));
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
    await store.write(choice, true);
    const file = join(dir, readdirSync(dir)[0]),
      old = readFileSync(file);
    await store.write(choice, false);
    expect((await store.read())?.engineStartup).toBe(false);
    writeFileSync(file, old);
    expect(await store.read()).toBeUndefined();
    locked = true;
    await expect(store.write(choice, true)).rejects.toThrow("locked");
    expect(await store.read()).toBeUndefined();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
