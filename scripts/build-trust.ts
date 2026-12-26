import { inventoryPin } from "../src/desktop/private-inventory";
import { verifier } from "../src/shared/authority";
import { origin } from "../src/shared/protocol";
import { createPublicKey } from "node:crypto";
import { repository } from "../src/desktop/updates";
export function trust(dev = false) {
  const repo = process.env.CUE_UPDATE_REPO;
  const pem = process.env.CUE_UPDATE_PUBLIC;
  let update = null;
  if (repo || pem) {
    const project = repository.parse(repo);
    if (!pem?.startsWith("-----BEGIN PUBLIC KEY-----")) throw Error("Expected a public key");
    const key = createPublicKey(pem);
    if (key.asymmetricKeyType !== "ed25519") throw Error("Expected an Ed25519 update key");
    update = { repo: project, key: key.export({ format: "pem", type: "spki" }).toString() };
  }
  const pairingOrigin = process.env.CUE_PAIRING_ORIGIN
    ? origin(process.env.CUE_PAIRING_ORIGIN, dev)
    : "";
  const url = process.env.BRIDGE_URL ? origin(process.env.BRIDGE_URL, dev) : "";
  const pin = process.env.CUE_INVENTORY_PUBLIC ?? "";
  if (pin || url.startsWith("https:")) inventoryPin(pin);
  const generation = process.env.CUE_GENERATION_PUBLIC ?? "";
  if (generation || url.startsWith("https:")) verifier(generation);
  return {
    UPDATE_SOURCE: JSON.stringify(update),
    PAIRING_ORIGIN: JSON.stringify(pairingOrigin),
    INVENTORY_PUBLIC: JSON.stringify(pin),
    GENERATION_PUBLIC: JSON.stringify(generation),
    RELAY_ORIGIN: JSON.stringify(url),
  };
}
