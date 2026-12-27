import { inventoryPin } from "../src/desktop/private-inventory";
import { verifier } from "../src/shared/authority";
import { origin } from "../src/shared/protocol";
import { createPublicKey } from "node:crypto";
import { repository } from "../src/desktop/updates";
import rolecall from "./rolecall-public.json";

export function trust(
  dev = false,
  env: Record<string, string | undefined> = process.env,
) {
  // Never mix custom endpoints or pins with the official deployment.
  const custom = Object.keys(rolecall).some((key) => env[key] !== undefined);
  const settings = custom ? env : rolecall;
  if (!settings.BRIDGE_URL) throw Error("Missing Cue relay origin");
  const url = origin(settings.BRIDGE_URL, dev);
  const local = dev && url.startsWith("http://127.0.0.1");
  if (!local && !settings.CUE_PAIRING_ORIGIN)
    throw Error("Missing Cue pairing origin");
  const repo = settings.CUE_UPDATE_REPO;
  const pem = settings.CUE_UPDATE_PUBLIC;
  let update = null;
  if (repo || pem) {
    const project = repository.parse(repo);
    if (!pem?.startsWith("-----BEGIN PUBLIC KEY-----"))
      throw Error("Expected a public key");
    const key = createPublicKey(pem);
    if (key.asymmetricKeyType !== "ed25519")
      throw Error("Expected an Ed25519 update key");
    update = {
      repo: project,
      key: key.export({ format: "pem", type: "spki" }).toString(),
    };
  }
  const pairingOrigin = settings.CUE_PAIRING_ORIGIN
    ? origin(settings.CUE_PAIRING_ORIGIN, local)
    : "";
  const pin = settings.CUE_INVENTORY_PUBLIC ?? "";
  const generation = settings.CUE_GENERATION_PUBLIC ?? "";
  if (!local || pin || generation) {
    if (!pin || !generation) throw Error("Both Cue public keys are required");
    inventoryPin(pin);
    verifier(generation);
  }
  return {
    UPDATE_SOURCE: JSON.stringify(update),
    PAIRING_ORIGIN: JSON.stringify(pairingOrigin),
    INVENTORY_PUBLIC: JSON.stringify(pin),
    GENERATION_PUBLIC: JSON.stringify(generation),
    RELAY_ORIGIN: JSON.stringify(url),
  };
}
