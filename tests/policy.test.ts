import { test, expect } from "bun:test";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Database } from "bun:sqlite";
import { counters, policy } from "../src/relay/policy";
import { readDesktopPolicy } from "../src/desktop/desktop-policy";
test("operator budgets survive restart and desktop policy rejects unknown switches", () => {
  const dir = mkdtempSync(join(tmpdir(), "cue-policy-"));
  try {
    const settings = readDesktopPolicy(dir);
    const file = join(dir, "limits.json");
    writeFileSync(file, JSON.stringify({ ...settings, controlKiB: 128 }));
    expect(readDesktopPolicy(dir).controlKiB).toBe(128);
    writeFileSync(file, '{"enableRemote":true}');
    expect(() => readDesktopPolicy(dir)).toThrow();
    expect(() => policy.parse({ jobsPerMinute: 0 })).toThrow();
    const path = join(dir, "test.sqlite");
    function attempt(minute: number) {
      const db = new Database(path);
      try {
        return counters(db, () => minute)("account:a", 1);
      } finally {
        db.close();
      }
    }
    expect(attempt(1)).toBe(true);
    expect(attempt(1)).toBe(false);
    expect(attempt(2)).toBe(true);
  } finally {
    rmSync(dir, { recursive: true });
  }
});
