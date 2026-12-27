import { setTimeout as delay } from "node:timers/promises";
import {databasePath} from "./host-files";
import { Database } from "bun:sqlite";
import { authority } from "../shared/authority";
import { chat, hash, type Chat, type Proof } from "../shared/protocol";
import type { Pair } from "./connection";

// Reserve a slot while clocks catch up. Normal verification still rejects future timestamps.
export async function waitForIssue(proof: Proof | undefined, deadline: number, signal: AbortSignal) {
  const issued = proof && "issued" in proof ? Number(proof.issued) * 1000 : 0;
  const wait = issued - Date.now();
  if (wait > 0 && wait <= 3000 && issued < deadline)
    await delay(wait + 1, undefined, {signal}).catch(()=>{});
  return issued;
}

export function jobAuthorization(
  path: string,
  origin: string,
  generation: string,
  lifetime: number,
) {
  const db = new Database(databasePath(path));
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
