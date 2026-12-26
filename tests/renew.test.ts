import { z } from "zod";
import { test, expect } from "bun:test";
import { renew } from "../src/desktop/renew";
import { secret, hash, saved, key } from "../src/shared/protocol";
import { fixture } from "../scripts/fixture";
import { authority } from "../src/shared/authority";
import { Database } from "bun:sqlite";
test("interrupted renewal resumes with just the committed credential", async () => {
  const original = { account: "alice", platform: "RoleCall", token: secret() };
  let stored = JSON.stringify(original),
    digest = hash(original.token),
    changes = 0;
  const vault = {
    store: async (value: string | null) => {
      stored = value!;
    },
    load: async () => stored,
  };
  const api = async (path: string, token: string, body?: object) => {
    if (path === "/binding") return { bound: hash(token) === digest };
    expect(hash(token)).toBe(digest);
    if (!body || !("digest" in body) || typeof body.digest !== "string")
      throw Error("Missing digest");
    digest = body.digest;
    changes++;
    throw Error("Lost reply");
  };
  await expect(renew({ ...original }, vault, api)).rejects.toThrow(
    "Lost reply",
  );
  const restored = saved.extend({ nextToken: key }).parse(JSON.parse(stored));
  await renew(restored, vault, api);
  expect(changes).toBe(1);
  expect(hash(restored.token)).toBe(digest);
  expect(stored).not.toContain(original.token);
});
test("overlap accepts both signing generations and rejects cross-role trust", () => {
  const a = fixture(),
    b = fixture(),
    db = new Database(":memory:");
  try {
    const generation = [a.trust.generation, b.trust.generation].join(",");
    const authenticate = authority(db, { ...a.trust, generation }, 30);
    const path = "/v1/chat/completions";
    for (const k of [a, b]) {
      const req = new Request(a.trust.origin + path, {
        method: "POST",
        headers: k.headers("alice", path, "{}"),
      });
      expect(authenticate(req, path, "{}")).toBe("alice");
      expect(authenticate(req, path, "{}")).toBeUndefined();
    }
    expect(() =>
      authority(
        db,
        { ...a.trust, generation, management: b.trust.generation },
        30,
      ),
    ).toThrow();
  } finally {
    db.close();
  }
});
