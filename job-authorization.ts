import { Database } from "bun:sqlite";
import { authority } from "./authority";
import { chat, hash, type Chat, type Proof } from "./protocol";
import type { Pair } from "./connection";

export function jobAuthorization(
  path: string,
  origin: string,
  generation: string,
  lifetime: number,
) {
  const db = new Database(path);
  const authenticate = authority(db, { origin, generation }, lifetime);
  return {
    close: () => db.close(),
    permits(pair: Pair, body: Chat, proof?: Proof) {
      if (!proof || !pair.deviceId) return false;
      if ("app" in proof)
        return !!pair.appHash && hash(proof.app) === pair.appHash;
      const route = "/v1/chat/completions";
      const request = new Request(origin + route, {
        method: "POST",
        headers: {
          "x-account": pair.account,
          "x-cue-issued": proof.issued,
          "x-cue-nonce": proof.nonce,
          authorization: proof.signature,
        },
      });
      if (authenticate(request, route, proof.raw) !== pair.account)
        return false;
      const original = chat.parse(JSON.parse(proof.raw));
      return (
        JSON.stringify(original) ===
        JSON.stringify({ ...body, model: pair.deviceId + "/" + body.model })
      );
    },
  };
}
export type JobAuthorization = ReturnType<typeof jobAuthorization>;
