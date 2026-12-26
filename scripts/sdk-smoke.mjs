import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { management, generation } from "../sdk/dist/index.js";
const privateKey = generateKeyPairSync("ed25519")
  .privateKey.export({ type: "pkcs8", format: "der" })
  .toString("base64");
const options = {
  origin: "https://example.invalid",
  privateKey,
  pinnedKey: async () =>
    generateKeyPairSync("ec", { namedCurve: "P-256" }).publicKey.export({
      format: "pem",
      type: "spki",
    }),
  transport: async (url, init) => {
    assert.equal(init.redirect, "error");
    assert.match(init.headers.Authorization, /^Cue /);
    return url.endsWith("/devices")
      ? Response.json([])
      : new Response("data: [DONE]\n\n");
  },
};
assert.deepEqual(await management(options).devices("one"), []);
assert.throws(() =>
  management({ ...options, origin: "http://example.invalid" }),
);
await assert.rejects(
  generation(options)
    .stream("one", {
      model: "00000000-0000-4000-8000-000000000001/ollama/example",
      messages: [{ role: "user", content: "test" }],
    })
    .next(),
  { status: 502 },
);
console.log("Node SDK passed");
