import { origin } from "../../sdk/src/schema";
export type RevocationNotice = (pin: {
  relay_alias: string;
  device_id: string;
}) => Promise<void>;
export function revocationNotice(
  env: NodeJS.ProcessEnv,
  send: typeof fetch,
): RevocationNotice | undefined {
  const key = env.CUE_REVOCATION_SECRET;
  if (!key) return;
  const site = origin(env.CUE_PAIRING_ORIGIN ?? "");
  return async (pin) => {
    const response = await send(site + "/api/cron/cue-cleanup", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(3000),
      headers: {
        authorization: "Bearer " + key,
        "content-type": "application/json",
      },
      body: JSON.stringify(pin),
    });
    await response.body?.cancel();
    if (!response.ok) throw Error("Cue key cleanup pending");
  };
}
