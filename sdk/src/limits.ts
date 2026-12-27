export const signatureSeconds = 30;
export const defaultOutput = 1024;
export const pairingMinutes = 5;
export const KiB = 1024;
export const maxTimerSeconds = Math.floor((2 ** 31 - 1) / 1000);
export const fields = {
  seconds: "Generation timeout (seconds)",
  parallel: "Simultaneous generations",
  queued: "Waiting requests (0 disables queue)",
  requestKiB: "Request size (KiB)",
  responseKiB: "Engine response and relay output (KiB)",
  maxModels: "Shared models",
};
export type Budget = Record<keyof typeof fields, number>;
export const defaults: Budget = {
  seconds: 300,
  parallel: 1,
  queued: 2,
  requestKiB: 512,
  responseKiB: 4096,
  maxModels: 64,
};
export const budgetKeys = Object.keys(fields) as (keyof Budget)[];
export function effective(local: Budget, relay: Budget) {
  const result = { ...local };
  for (const key of budgetKeys) result[key] = Math.min(local[key], relay[key]);
  return result;
}
