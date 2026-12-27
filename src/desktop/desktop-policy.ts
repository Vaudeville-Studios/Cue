import { z } from "zod";
import { join } from "node:path";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { defaults, signatureSeconds } from "../shared/limits";
const count = z.int().positive();
const ms = count.max(2 ** 31 - 1);
export const desktopPolicy = z.strictObject({
  signatureSeconds: count.default(signatureSeconds),
  updateMiB: count.default(512),
  updateMs: ms.default(180000),
  controlKiB: count.default(32),
  discoveryKiB: count.default(defaults.responseKiB),
  launcherMs: ms.optional(), // Read pre-isolation limits files.
  discoveryMs: ms.default(2500),
  managementMs: ms.default(8000),
  bindingMs: ms.default(5000),
  handshakeMs: ms.default(10000),
  sessionRequests: count.default(10000),
  activityEntries: count.default(10),
});
export const localDefaults = desktopPolicy.parse({});
export function readDesktopPolicy(dir: string) {
  const file = join(dir, "limits.json");
  if (!existsSync(file)) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, JSON.stringify(localDefaults, null, 2), {
      flag: "wx",
      mode: 0o600,
    });
  }
  return desktopPolicy.parse(
    JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, "")),
  );
}
