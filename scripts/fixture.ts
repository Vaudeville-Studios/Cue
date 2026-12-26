import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { hash } from "../src/shared/protocol";
export function fixture() {
  const management = generateKeyPairSync("ed25519"),
    generation = generateKeyPairSync("ed25519");
  const origin = "https://fixture.example.org";
  const trust = {
    origin,
    management: management.publicKey
      .export({ format: "der", type: "spki" })
      .toString("base64"),
    generation: generation.publicKey
      .export({ format: "der", type: "spki" })
      .toString("base64"),
  };
  function headers(
    account: string,
    path: string,
    body?: string,
    device?: string,
    issued = Date.now(),
    signer = path === "/v1/chat/completions" ? generation : management,
  ) {
    const time = String(Math.floor(issued / 1000)),
      nonce = randomUUID();
    const data = JSON.stringify([
      "cue-v1",
      origin,
      device ? "DELETE" : body ? "POST" : "GET",
      path,
      account,
      device ?? null,
      time,
      nonce,
      hash(body ?? ""),
    ]);
    return {
      "content-type":"application/json",
      "x-account": account,
      "x-cue-issued": time,
      "x-cue-nonce": nonce,
      ...(device ? { "x-device": device } : {}),
      authorization:
        "Cue " +
        sign(null, Buffer.from(data), signer.privateKey).toString("base64url"),
    };
  }
  function options(pair: typeof management, relay: () => string) {
    return {
      origin: trust.origin,
      privateKey: pair.privateKey
        .export({ format: "der", type: "pkcs8" })
        .toString("base64"),
      transport: (url: string, init: RequestInit) =>
        fetch(relay() + new URL(url).pathname, init),
    };
  }
  return { trust, headers, management, generation, options };
}

export function relayApi(auth:ReturnType<typeof fixture>,url:()=>string){
  return (
    account: string,
    path: string,
    b?: object,
    signal?: AbortSignal,
    token?: string,
  ) =>
    fetch(url() + path, {
      method: b ? "POST" : "GET",
      headers: token
        ? { "content-type":"application/json", authorization: "Bearer " + token }
        : auth.headers(account, path, JSON.stringify(b)),
      body: JSON.stringify(b),
      signal,
    });
}
