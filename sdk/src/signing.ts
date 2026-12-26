import { createHash } from "node:crypto";
export function signingPayload(
  origin: string,
  method: string,
  path: string,
  account: string,
  device: string | null,
  time: string,
  nonce: string,
  body: string,
) {
  return JSON.stringify([
    "cue-v1",
    origin,
    method,
    path,
    account,
    device,
    time,
    nonce,
    createHash("sha256").update(body).digest("hex"),
  ]);
}
export function comparison(account: string, id: string, publicKey: string) {
  return createHash("sha256")
    .update(JSON.stringify(["cue-pin-v1", account, id, publicKey]))
    .digest("hex")
    .slice(0, 16)
    .toUpperCase()
    .match(/.{4}/g)!
    .join(" ");
}
