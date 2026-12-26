// Contract for the local control tab. Never exposed through the relay.
import { profile } from "./profiles";
import { z } from "zod";
import type { Engine, adapters } from "./engine";
import {
  computerName,
  identity,
  defaultBudget,
  inventory,
  outputLimit,
} from "../shared/protocol";
export const selection = z.strictObject({
  models: inventory.min(1),
  textModels: inventory.optional(),
  limit: outputLimit,
  limits: defaultBudget,
});
export const action = z.discriminatedUnion("op", [
  z.strictObject({
    op: z.enum([
      "update",
      "scan",
      "pair",
      "pairBrowser",
      "pending",
      "pause",
      "cancel",
      "revoke",
      "status",
      "quit",
      "rotate",
      "disableKey",
    ]),
  }),
  z.strictObject({
    op: z.enum(["startup", "engineStartup"]),
    enabled: z.boolean(),
  }),
  z.strictObject({op:z.literal("reset"),confirm:z.literal("erase")}),
  z.strictObject({
    op: z.literal("rename"),
    nickname: computerName.nullable(),
  }),
  z.strictObject({ op: z.literal("configure"), profile }),
  z.strictObject({ op: z.literal("remove"), engine: profile.shape.engine }),
  z.strictObject({ op: z.literal("launch"), engine: profile.shape.engine }),
  z.strictObject({
    op: z.literal("approve"),
    ...identity.shape,
    confirmed:z.literal(true), comparison: z.string().min(1),
  }),
  z.strictObject({
    op: z.literal("start"),
    pauseRevision: z.int().nonnegative(),
    ...selection.shape,
  }),
]);
export type Operation = z.infer<typeof action>["op"];

export type Snapshot = {
  updateStatus?: string;
  downloading?: boolean;
  pauseRevision: number;
  launcherMs: number;
  engines: {
    name: Engine;
    port: number;
    latencyMs?: number;
    state: Awaited<
      ReturnType<ReturnType<typeof adapters>["discover"]>
    >["state"];
    canStart: boolean;
  }[];
  startup?: boolean;
  engineStartup?: boolean;
  trayAvailable: boolean;
  browserPairing: boolean;
  remembered: string[];
  textModels?: string[];
  preferenceWarning: string;
  appCleanup?: boolean;
  appEnabled: boolean;
  privateMode?: boolean;
  unconfirmed: boolean;
  state: string;
  name: string;
  nickname?: string;
  url: string;
  modelStates?: Record<string, string>;
  models: string[];
  shared: string[];
  limit: number;
  limits: z.infer<typeof defaultBudget>;
  relayLimits?: z.infer<typeof defaultBudget>;
  account?: string;
  accent?: string;
  platform?: string;
  counts?: { active: number; waiting: number };
  recent: {
    engine?: string;
    detail?: string;
    waitMs?: number;
    tps?: number;
    time: string;
    result: "Completed" | "Cancelled" | "Engine failed" | "Check computer clock" | "Request verification failed" | "Request outside sharing limits";
    ms: number;
  }[];
};

import type { Startup } from "./startup";
import type { Launcher } from "./engine-launch";
import type { localDefaults } from "./desktop-policy";
export type DesktopOptions = {
  terminal?: boolean;
  inventoryPin?: string;
  generationKey?: string;
  signingOrigin?: string;
  startup?: Startup;
  launcher?: Launcher;
  policy?: typeof localDefaults;
  port?: number;
  pairingPage?: string;
  windowAction?: (name: "minimize" | "maximize") => void;
  onClose?: () => void;
  trayAvailable?: boolean | (() => boolean);
  preferencesDir?: string;
  openPairing?: (code: string) => boolean;
};
