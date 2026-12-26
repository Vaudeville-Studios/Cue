import { signingPayload } from "../../sdk/src/signing";
import { createPublicKey, verify } from "node:crypto";
import type { Database } from "bun:sqlite";
import { label } from "./protocol";
export const signatureHeader = /^Cue ([\w-]{86})$/;
export type Trust = {
  operations?: string;
  management: string;
  generation: string;
  origin: string;
};
export function verifier(pins: string) {
  const keys = pins.split(",").map(parseKey);
  if (new Set(pins.split(",")).size !== keys.length)
    throw Error("Duplicate verification key");
  return keys;
}
function parseKey(encoded: string) {
  const key = createPublicKey({
    key: Buffer.from(encoded, "base64"),
    type: "spki",
    format: "der",
  });
  if (
    key.asymmetricKeyType !== "ed25519" ||
    key.export({ type: "spki", format: "der" }).toString("base64") !== encoded
  )
    throw Error("Expected Ed25519");
  return key;
}
export function authority(
  db: Database,
  trust: Omit<Trust, "management"> & { management?: string },
  lifetime: number,
) {
  const management = trust.management ? verifier(trust.management) : undefined,
    generation = verifier(trust.generation);
  const operators = trust.operations ? verifier(trust.operations) : undefined;
  if (
    operators?.some((o) =>
      [...generation, ...(management ?? [])].some((k) => o.equals(k)),
    )
  )
    throw Error("Separate operator key required");
  if (management?.some((m) => generation.some((g) => m.equals(g))))
    throw Error("Separate Cue signing keys required");
  db.run(
    "CREATE TABLE IF NOT EXISTS used_requests (nonce TEXT PRIMARY KEY, expires INTEGER)",
  );
  db.run("CREATE INDEX IF NOT EXISTS request_expiry ON used_requests(expires)");
  const accept = db.query("INSERT OR IGNORE INTO used_requests VALUES(?,?)");
  return (req: Request, path: string, body: string) => {
    const h = req.headers;
    const account = label.parse(h.get("x-account"));
    const nonce = h.get("x-cue-nonce") ?? "";
    const time = h.get("x-cue-issued") ?? "";
    const sig = h.get("authorization")?.match(signatureHeader)?.[1];
    const now = Math.floor(Date.now() / 1000);
    if (
      !sig ||
      !/^\d+$/.test(time) ||
      !/^[-\da-f]{36}$/.test(nonce) ||
      Number(time) > now ||
      now - Number(time) >= lifetime
    )
      return;
    const message = signingPayload(
      trust.origin,
      req.method,
      path,
      account,
      h.get("x-device"),
      time,
      nonce,
      body,
    );
    const signingKey =
      path === "/v1/chat/completions"
        ? generation
        : path === "/safety"
          ? operators
          : management;
    if (
      !signingKey ||
      !signingKey.some((pin) =>
        verify(null, Buffer.from(message), pin, Buffer.from(sig, "base64url")),
      )
    )
      return;
    db.run("DELETE FROM used_requests WHERE expires<=?", [now]);
    if (accept.run(nonce, Number(time) + lifetime).changes === 1)
      return account;
  };
}
