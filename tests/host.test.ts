import { expect, test } from "bun:test";
import {
  chmodSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
  linkSync,
  mkdirSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { readDesktopPolicy } from "../src/desktop/desktop-policy";
import { preferences } from "../src/desktop/preferences";
import { saved, secret } from "../src/shared/protocol";
import { defaults } from "../src/shared/limits";

import { databasePath, UnsafeStorage } from "../src/desktop/host-files";
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), "cue-boundary-"));
  const other = join(dir, "external"),
    root = join(dir, "data");
  mkdirSync(other);
  mkdirSync(root);
  return {
    root,
    other,
    [Symbol.dispose]() {
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
test("policy rejects an external hard link", () => {
  using f = fixture();
  const external = join(f.other, "file");
  writeFileSync(external, "{}");
  linkSync(external, join(f.root, "limits.json"));
  expect(() => readDesktopPolicy(f.root)).toThrow();
});
test("preferences do not write through a redirected choices directory", async () => {
  using f = fixture();
  const path = join(f.root, "choices");
  symlinkSync(f.other, path, "junction");
  let savedKey = false;
  const store = preferences(
    path,
    saved.parse({ account: "user", platform: "app", token: secret() }),
    {
      load: async () => null,
      store: async () => {
        savedKey = true;
      },
    },
  );
  await expect(
    store.write({ models: ["ollama/sample"], limits: defaults, limit: 1024 }),
  ).rejects.toThrow();
  expect(savedKey).toBe(false);
});

import { isolatedDecoder } from "../src/desktop/decoder-process";
import { workerName } from "../src/desktop/worker-name";
test("a packaged worker with a mismatched digest cannot start", async () => {
  const start = isolatedDecoder(
    join(import.meta.dir, "../dist", workerName),
    "0".repeat(64),
  );
  try {
    await expect(start(false, AbortSignal.timeout(5000))).rejects.toThrow(
      "Worker integrity",
    );
  } finally {
    await start.shutdown();
  }
});

test.skipIf(process.platform === "win32")(
  "legacy group writable roots require a private directory",
  () => {
    using f = fixture();
    chmodSync(f.root, 0o775);
    expect(() => readDesktopPolicy(f.root)).toThrow(UnsafeStorage);
    chmodSync(f.root, 0o700);
    expect(readDesktopPolicy(f.root).controlKiB).toBe(32);
  },
);
test("the replay store rejects linked SQLite sidecars", () => {
  using f = fixture();
  const path = join(f.root, "job-nonces.sqlite");
  const external = join(f.other, "fake");
  writeFileSync(external, "");
  linkSync(external, path + "-wal");
  expect(() => databasePath(path)).toThrow(UnsafeStorage);
});
