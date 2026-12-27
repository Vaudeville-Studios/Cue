import { z } from "zod";
import { secret, hash, type storedPair } from "../shared/protocol";
import type { Vault } from "./profiles";
type Binding = z.infer<typeof storedPair>;
export const binding = z.strictObject({ bound: z.boolean() });
export async function stillBound(
  pair: Binding,
  api: (path: string, token: string) => Promise<unknown>,
) {
  if (binding.parse(await api("/binding", pair.token)).bound) return true;
  return pair.nextToken
    ? binding.parse(await api("/binding", pair.nextToken)).bound
    : false;
}

export async function renew(
  pair: Binding,
  vault: Vault,
  api: (path: string, token: string, body?: object) => Promise<unknown>,
) {
  const next = pair.nextToken ?? secret();
  // Keep both until the relay commits and the new credential is durable.
  const committed =
    pair.nextToken && binding.parse(await api("/binding", next)).bound;
  if (!committed) {
    if (!pair.nextToken) {
      await vault.store(JSON.stringify({ ...pair, nextToken: next }));
      pair.nextToken = next;
    }
    z.strictObject({ renewed: z.literal(true) }).parse(
      await api("/renew", pair.token, { digest: hash(next) }),
    );
  }
  await vault.store(
    JSON.stringify({ ...pair, token: next, nextToken: undefined }),
  );
  pair.token = next;
  delete pair.nextToken;
}

export async function revokeBinding(
  pair: Pick<Binding, "token" | "nextToken">,
  api: (path: string, token: string) => Promise<unknown>,
) {
  const receipt = z.strictObject({ revoked: z.literal(true) });
  receipt.parse(await api("/device", pair.token));
  if (pair.nextToken) receipt.parse(await api("/device", pair.nextToken));
}
