import { z } from "zod";
import { origin } from "../sdk/src/schema";

export async function cleanup(env: NodeJS.ProcessEnv, send: typeof fetch) {
  const token = env.CUE_CLEANUP_SECRET;
  if (!token) throw Error("Missing cleanup credential");
  const site = origin(env.CUE_PAIRING_ORIGIN ?? "");
  const response = await send(site + "/api/cron/cue-cleanup", {
    method: "POST",
    headers: { Authorization: "Bearer " + token },
    redirect: "error",
    signal: AbortSignal.timeout(60000),
  });
  if (!response.ok) throw Error("Cleanup failed: " + response.status);
  const count = z.int().nonnegative();
  const receipt = z
    .strictObject({ removed: count, attempted: count })
    .safeParse(await response.json());
  if (!receipt.success || receipt.data.removed !== receipt.data.attempted)
    throw Error("Incomplete cleanup receipt");
}
if (import.meta.main) await cleanup(process.env, fetch);
