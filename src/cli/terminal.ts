import { engineNames } from "../shared/catalog";
import { profile } from "../desktop/profiles";
import { selection } from "../desktop/controls";
import { budgetKeys, effective } from "../shared/limits";
import type { CueService } from "../desktop/service";

export const help = [
  "pair                          Get a one-time pairing code",
  "pending                       Show the account and verification groups",
  "approve                       Enter matching groups at the hidden prompt",
  "reject                        Forget a pending request",
  "scan                          Find models on configured loopback ports",
  "configure <engine> <port> [key]   Add or replace a profile. Type key literally for a hidden prompt",
  "remove <engine>               Remove a profile while paused",
  "launch <engine>               Start a supported installed engine",
  "engine-startup on|off         Launch remembered engines on first scan",
  "limits [field=value ...]      Inspect or stage limits while paused",
  "share <engine/model> [...]    Share only these exact models",
  "resume                        Share the remembered selection",
  "status | activity             Show connection or recent outcomes",
  "cancel | pause                Stop jobs or stop sharing",
  "revoke confirm                Disconnect this computer and erase the pairing",
  "update                        Download a verified release, then use status",
  "quit                          Stop sharing and exit",
  "Profiles: " +
    engineNames.join(", ") +
    ". Use engine@name for another instance.",
].join("\n");

export function terminal(
  service: CueService,
  secret: (prompt: string) => Promise<string>,
  remember = false,
) {
  let pending:
    { platform: string; account: string; comparison: string; confirmed:true } | undefined;
  let edited:
    | { limit: number; limits: ReturnType<CueService["snapshot"]>["limits"] }
    | undefined;
  function report() {
    const s = service.snapshot();
    return [
      s.updateStatus,
      s.name + " / " + s.state + " / " + (s.platform ?? "Not paired"),
      s.account && "Account " + s.account,
      s.unconfirmed && "Unconfirmed pairing. Revoke before pairing again.",
      "Shared " + (s.shared.join(" ") || "none"),
      "Remembered " + (s.remembered.join(" ") || "none"),
      s.counts &&
        "Active " + s.counts.active + " / waiting " + s.counts.waiting,
      s.engineStartup !== undefined &&
        "Engine startup " + (s.engineStartup ? "on" : "off"),
      s.preferenceWarning,
    ]
      .filter(Boolean)
      .join("\n");
  }
  function inventory() {
    const s = service.snapshot();
    return [
      ...s.engines.map((e) =>
        [
          e.name,
          e.port,
          e.state,
          e.latencyMs === undefined ? "" : e.latencyMs + "ms",
          e.canStart ? "launch available" : "",
        ]
          .join(" ")
          .trim(),
      ),
      ...s.models.map((m) => m + " " + (s.modelStates?.[m] ?? "")),
      !s.models.length
        ? "No text models found. Check engine ports and scan again."
        : "",
    ]
      .filter(Boolean)
      .join("\n");
  }
  async function run(line: string): Promise<string> {
    const [op, ...args] = line.trim().split(/\s+/);
    const s = service.snapshot();
    const first = args[0];
    if (!args.length)
      switch (op) {
        case "help":
          return help;
        case "update":
          await service.execute({ op });
          return report();
        case "status":
          await service.execute({ op });
          return report();
        case "activity":
          return (
            s.recent.map((entry) => JSON.stringify(entry)).join("\n") ||
            "No requests this session."
          );
        case "pause":
          service.pause();
          return report();
        case "cancel":
          service.cancel();
          return "Cancellation requested.";
        case "pair": {
          if (!s.url)
            return "Discovery build. Pairing requires a platform build.";
          if (s.account) return "Already paired. Revoke before pairing again.";
          pending = undefined;
          const result = await service.execute({ op });
          if ("code" in result)
            return (
              result.platform +
              " / " +
              result.code +
              " / expires in " +
              result.minutes +
              " minutes. Enter it on the platform, then type pending."
            );
          break;
        }
        case "pending": {
          pending = undefined;
          const result = await service.execute({ op });
          if (
            !("comparison" in result) ||
            !result.account ||
            !result.comparison
          )
            return "Waiting for a claim.";
          const { platform, account, comparison } = result;
          if (!result.confirmed) return ["Account " + account, "Verify " + comparison, "Confirm on the platform first, then type pending again."].join("\n");
          pending = { platform, account, comparison, confirmed:true };
          return [
            platform,
            "Account " + account,
            "Verify " + comparison,
            "Check the platform account. Type approve to verify all four groups, or reject.",
          ].join("\n");
        }
        case "reject":
          if (s.account) return "Use revoke confirm to disconnect.";
          pending = undefined;
          await service.execute({ op: "revoke" });
          return "Pending request forgotten.";
        case "scan":
          await service.execute({ op });
          return inventory();
      }
    if (op === "approve") {
      if (
        !pending ||
        args.length ||
        (await secret("Type all four matching groups")).trim().toUpperCase() !==
          pending.comparison
      )
        return "No matching approval. Run pending and compare all four groups.";
      const approval = pending;
      pending = undefined;
      await service.execute({ op, ...approval });
      return report() + "\nRun scan, then share the models you choose.";
    }
    if (op === "revoke" && args.length === 1 && first === "confirm") {
      await service.execute({ op });
      pending = edited = undefined;
      return report();
    }
    if (
      op === "configure" &&
      (args.length === 2 || (args.length === 3 && args[2] === "key")) &&
      /^\d+$/.test(args[1])
    ) {
      const row = profile.parse({ engine: first, port: Number(args[1]) });
      if (args[2]) row.key = await secret("Local engine API key");
      await service.execute({ op, profile: row });
      return inventory();
    }
    if ((op === "remove" || op === "launch") && args.length === 1) {
      await service.execute({ op, engine: first });
      return inventory();
    }
    if (
      op === "engine-startup" &&
      args.length === 1 &&
      (first === "on" || first === "off")
    ) {
      if (!remember) return "Engine startup requires --remember.";
      await service.execute({ op: "engineStartup", enabled: first === "on" });
      return report();
    }
    const { limit, limits } = edited ?? s;
    if (op === "limits") {
      if (args.length) {
        if (s.shared.length) return "Pause before changing limits.";
        const draft = { limit, limits: { ...limits } };
        for (const arg of args) {
          const match = /^([a-zA-Z]+)=(\d+)$/.exec(arg);
          if (!match) return "Use field=value.";
          const key = budgetKeys.find((k) => k === match[1]);
          if (key) draft.limits[key] = Number(match[2]);
          else if (match[1] === "limit") draft.limit = Number(match[2]);
          else return "Unknown limit. Run limits to see the names.";
        }
        selection.pick({ limit: true, limits: true }).parse(draft);
        edited = draft;
      }
      const values = edited ?? s;
      return [
        edited ? "Staged for next share" : "Current",
        "limit=" + values.limit + " output tokens",
        ...budgetKeys.map((k) => k + "=" + values.limits[k]),
        s.relayLimits
          ? "Effective " +
            JSON.stringify(effective(values.limits, s.relayLimits))
          : "",
      ]
        .filter(Boolean)
        .join("\n");
    }
    if ((op === "share" && args.length) || (op === "resume" && !args.length)) {
      const models = op === "resume" ? s.remembered : args;
      if (!s.account || s.unconfirmed) return "Complete pairing first.";
      if (
        !models.length ||
        new Set(models).size !== models.length ||
        !models.every((m) => s.models.includes(m))
      )
        return "Scan and select available models by exact name, once each.";
      await service.execute({
        op: "start",
        models,
        textModels: s.textModels?.filter(m=>models.includes(m)),
        limit,
        limits,
        pauseRevision: s.pauseRevision,
      });
      edited = undefined;
      return report();
    }
    return "Unknown command or arguments. Type help.";
  }
  return async (line: string) => {
    try {
      return (await run(line)).replace(/[\p{C}\p{Zl}\p{Zp}]/gu, (c) =>
        c === "\n" ? c : "?",
      );
    } catch {
      return "Action failed. Check pairing, engine settings, limits and credential storage. Run status.";
    }
  };
}
