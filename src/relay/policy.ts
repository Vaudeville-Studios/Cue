import { pairingMinutes, signatureSeconds } from "../shared/limits";
import { z } from "zod";
import { defaultBudget } from "../shared/protocol";
import { Database } from "bun:sqlite";
const count = z.int().positive();
export const policy = z.strictObject({
  privateMode: z.boolean().default(true),
  limits: defaultBudget,
  pairingMinutes: count.default(pairingMinutes),
  devices: count.default(8),
  pending: count.default(512),
  sockets: count.default(512),
  claimsPerMinute: count.default(6),
  jobsPerMinute: count.default(30),
  requestsPerMinute: count.default(120),
  globalPerMinute: count.default(6000),
  framesPerMinute: count.default(80000),
  idleSeconds: count.max(255).default(45),
  signatureSeconds: count.default(signatureSeconds),
});
if (import.meta.main) console.log(JSON.stringify(policy.parse({}), null, 2));
export function counters(
  db: Database,
  clock = () => Math.floor(Date.now() / 60000),
) {
  db.run(
    "CREATE TABLE IF NOT EXISTS quota (scope TEXT PRIMARY KEY, minute INTEGER, hits INTEGER)",
  );
  const bump = db.query<{ hits: number }, [string, number]>(
    "INSERT INTO quota VALUES(?,?,1) ON CONFLICT(scope) DO UPDATE SET hits=CASE WHEN minute=excluded.minute THEN hits+1 ELSE 1 END, minute=excluded.minute RETURNING hits",
  );
  let last = -1;
  return (scope: string, max: number) => {
    const minute = clock();
    if (minute !== last) {
      db.run("DELETE FROM quota WHERE minute<?", [minute]);
      last = minute;
    }
    return bump.get(scope, minute)!.hits <= max;
  };
}
