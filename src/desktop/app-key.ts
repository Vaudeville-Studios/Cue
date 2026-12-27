import { receipts } from "./device-reply";
import type { z } from "zod";
import { hash, secret, type saved } from "../shared/protocol";
import type { Vault } from "./profiles";
export async function changeAppKey(
  pair: z.infer<typeof saved>,
  vault: Vault,
  api: (path: string, token: string, body?: object) => Promise<unknown>,
  create: boolean,
) {
  if (create && pair.appCleanup)
    throw Error("Disable the previous app key first");
  const value = create ? secret() : undefined;
  await vault.store(
    JSON.stringify({ ...pair, appHash: undefined, appCleanup: true }),
  );
  delete pair.appHash;
  pair.appCleanup = true;
  const digest = value ? hash(value) : undefined;
  receipts["/api-key"].parse(
    await api("/api-key", pair.token, { digest: digest ?? null }),
  );
  await vault.store(
    JSON.stringify({ ...pair, appHash: digest, appCleanup: undefined }),
  );
  delete pair.appCleanup;
  pair.appHash = digest;
  return value;
}
