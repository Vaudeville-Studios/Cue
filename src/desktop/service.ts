import { management } from "./management";
import { changeAppKey } from "./app-key";
import { deviceKeys, comparison } from "./sealed";
import { renew, revokeBinding, stillBound, binding } from "./renew";
import { brand } from "../shared/brand";
import { preferences } from "./preferences";
import { artifact, download, source } from "./updates";
import { localDefaults } from "./desktop-policy";
import { defaultOutput, defaults, type Budget } from "../shared/limits";
import { studio, hideModels } from "./private-inventory";
import { z } from "zod";
import { isolatedDecoder } from "./decoder-process";
import { workerName } from "./worker-name";
import { adapters } from "./engine";
import { join } from "node:path";
import { jobAuthorization } from "./job-authorization";
import { connect } from "./connection";
import { secret, claim, offer, saved, storedPair } from "../shared/protocol";
import { action, type Snapshot, type DesktopOptions } from "./controls";
import type { Vault } from "./profiles";
import { catalog } from "../shared/catalog";
export async function cueService(
  url: string,
  vault: Vault,
  engine = adapters(undefined, localDefaults, isolatedDecoder(join(import.meta.dir,workerName))),
  {
    policy = localDefaults,
    terminal = false,
    inventoryPin,
    generationKey,
    signingOrigin = url,
    onClose,
    trayAvailable = false,
    preferencesDir,
    openPairing,
    launcher,
    startup,
  }: DesktopOptions = {},
) {
  if (
    url.startsWith("https:") &&
    (!inventoryPin ||
      !generationKey ||
      !preferencesDir ||
      signingOrigin !== url)
  )
    throw Error("Missing verified relay configuration");
  const authorization = generationKey
    ? jobAuthorization(
        preferencesDir
          ? join(preferencesDir, "..", "job-nonces.sqlite")
          : ":memory:",
        signingOrigin,
        generationKey,
        policy.signatureSeconds,
      )
    : undefined;
  const previewId = secret();
  const previous = url ? await vault.load() : null;
  let pair: z.infer<typeof storedPair> | undefined = previous
    ? storedPair.parse(JSON.parse(previous))
    : undefined;
  if (pair && !pair.twoPhase) pair.unconfirmed = true;
  function localChoices() {
    return preferencesDir && pair && !pair.unconfirmed
      ? preferences(preferencesDir, pair, vault, policy.controlKiB)
      : undefined;
  }
  const restored = await localChoices()?.read();
  let engineStartup = restored?.engineStartup ?? false;
  let firstScan = true;
  let remembered = restored?.models ?? [], textModels = restored?.textModels ?? [],
    preferenceWarning =
      pair?.preferenceKey && !restored
        ? "Saved settings could not be verified. Select your models again and check your limits."
        : "";
  let keys: Awaited<ReturnType<typeof deviceKeys>> | undefined;
  let deviceId = "",
    pending = "",
    state = "Paused",
    models: string[] = [],
    shared: string[] = [],
    limits = restored?.limits ?? defaults,
    limit = restored?.limit ?? defaultOutput;
  let relayLimits: Budget | undefined;
  let connection: ReturnType<typeof connect> | undefined;
  const recent: Snapshot["recent"] = [];
  let pauseRevision = 0, activityRevision = 0;
  let login: boolean | undefined;
  try {
    login = startup?.read();
  } catch {
    login = undefined;
  }
  let modelStates: Record<string, string> = {};
  let engines: Snapshot["engines"] = [];
  async function scan() {
    const deadline = AbortSignal.any([stop.signal, AbortSignal.timeout(90000)]);
    const inventory = await Promise.all(
      engine.local.list().map(async ({ name, port }) => ({
        name,
        port,
        ...(await engine.discover(name, deadline)),
      })),
    );
    modelStates = Object.assign({}, ...inventory.map((r) => r.modelStates));
    models = inventory.flatMap((item) => item.models);
    engines = inventory.map(({ name, state, port, latencyMs }) => ({
      latencyMs,
      name,
      port,
      state,
      canStart:
        port === catalog[name]?.port &&
        state === "offline" &&
        !!launcher?.available(name),
    }));
  }
  const stop = new AbortController();
  let downloading = false;
  let updateStatus = source ? "" : "Downloads unavailable in this build.";
  function snapshot(): Snapshot {
    return {
      updateStatus,
      downloading: source ? downloading : undefined,
      pauseRevision,
      launcherMs: policy.launcherMs,
      state,
      counts: connection?.counts(),
      nickname: pair?.nickname,
      name: studio(pair?.deviceId || deviceId || previewId),
      url,
      startup: login,
      engineStartup:
        launcher && preferencesDir && remembered.length
          ? engineStartup
          : undefined,
      engines,
      modelStates,
      trayAvailable:
        typeof trayAvailable === "function" ? trayAvailable() : trayAvailable,
      browserPairing: !!openPairing,
      remembered, textModels,
      preferenceWarning,
      appEnabled: !!pair?.appHash,
      privateMode: !!inventoryPin,
      appCleanup: pair?.appCleanup,
      unconfirmed: !!pair?.unconfirmed,
      models,
      shared,
      limit,
      limits,
      relayLimits,
      account: pair?.account,
      accent: pair?.unconfirmed ? undefined : pair?.accent,
      platform: pair?.platform,
      recent,
    };
  }
  function pause() {
    pauseRevision++;
    connection?.close();
    connection = undefined;
    relayLimits = undefined;
    shared = [];
    state = "Paused";
  }
  const cancel = () => connection?.cancel();
  const api = management(url, policy, stop.signal);
  async function pendingClaim() {
    if (!pending || pair) throw Error("No pending pairing");
    const { account, platform, accent, confirmed } = claim.parse(await api("/pending", pending));
    const code = account && keys ? comparison(account, deviceId, keys.publicKey) : undefined;
    return { account, platform, accent, confirmed, comparison: code };
  }
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    stop.abort();
    pause();
    authorization?.close();
    launcher?.close();
    onClose?.();
  }
  let checkAfter = 0;
  async function clearPair(reset: boolean) {
    try {
      if (pair && preferencesDir) await preferences(preferencesDir,pair,vault,policy.controlKiB).clear();
      preferenceWarning = "";
    } catch {
      if (reset) throw Error("Preferences not removed");
      preferenceWarning = `${brand.name} could not remove the old local model preferences.`;
    }
    if (pair) pair.unconfirmed = true;
    await vault.store(null);
    engineStartup = false;
    remembered = []; textModels = [];
    limit = defaultOutput;
    limits = defaults;
    pair = keys = undefined;
    deviceId = pending = "";
    checkAfter = 0;
  }
  async function execute(input: unknown) {
    const a = action.parse(input);
    if (closed || (a.op === "start" && a.pauseRevision !== pauseRevision))
      throw Error();
    if (pair?.twoPhase && !pair.unconfirmed && !connection &&
        (a.op === "status" || a.op === "scan" || a.op === "start") &&
        (a.op === "start" || Date.now() >= checkAfter)) {
      checkAfter = Date.now() + 60000;
      const bound = await stillBound(pair, api).catch(() => null);
      if (closed || (a.op === "start" && (a.pauseRevision !== pauseRevision || bound === null)))
        throw Error("Sharing cancelled");
      if (bound === false) {
        pause();
        await clearPair(false);
        if (a.op === "start") throw Error("Pairing revoked");
      }
    }
    switch (a.op) {
      case "update":
        if (!source || downloading) break;
        downloading = true;
        updateStatus = "Checking GitHub for a verified update...";
        void download(source, artifact(terminal ? "terminal" : "desktop"), policy, stop.signal)
          .then(result => { updateStatus = result; })
          .catch(() => { updateStatus = "Update failed. Check your connection, download limits and release signature."; })
          .finally(() => { downloading = false; });
        break;
      case "configure":
      case "remove": {
        if (shared.length) throw Error("Pause sharing first");
        const name = a.op === "configure" ? a.profile.engine : a.engine;
        const remaining = remembered.filter((id) => !id.startsWith(name + "/"));
        const remainingText = textModels.filter(m=>remaining.includes(m));
        const prefs = localChoices();
        if (remaining.length)
          await prefs?.write({ models: remaining, textModels: remainingText, limit, limits }, false);
        else await prefs?.clear();
        await engine.local.update(
          name,
          a.op === "configure" ? a.profile : undefined,
        );
        remembered = remaining; textModels = remainingText;
        engineStartup = false;
        await scan();
        break;
      }
      case "engineStartup": {
        const choices = localChoices();
        if (!launcher || !choices || !remembered.length)
          throw Error("Unavailable");
        await choices.write({ models: remembered, textModels, limit, limits }, a.enabled);
        engineStartup = a.enabled;
        break;
      }
      case "startup":
        if (!startup || login === undefined) throw Error("Unavailable");
        startup.set(a.enabled);
        login = startup.read();
        break;
      case "launch":
        if (
          !launcher ||
          !engines.some((row) => row.name === a.engine && row.canStart)
        )
          throw Error("Unavailable");
        if ((await engine.discover(a.engine, stop.signal)).state === "offline" && !closed)
          launcher.start(a.engine);
        await scan();
        break;
      case "scan":
        await scan();
        if (firstScan && engineStartup && launcher && !closed) {
          for (const row of engines) {
            if (
              row.canStart &&
              remembered.some((m) => m.startsWith(row.name + "/"))
            ) {
              try {
                launcher.start(row.name);
              } catch {
                preferenceWarning =
                  "An engine could not start. Open it manually and scan again.";
              }
            }
          }
        }
        firstScan = false;
        break;
      case "pairBrowser":
      case "pair": {
        if (!url || pair) throw Error();
        if (pending) await api("/device", pending);
        pending = secret();
        deviceId = crypto.randomUUID();
        keys = await deviceKeys();
        const result = offer.parse(
          await api("/pair", pending, {
            name: studio(deviceId), twoPhase:true,
            id: deviceId,
            publicKey: keys.publicKey,
          }),
        );
        let opened = false;
        if (a.op === "pairBrowser" && openPairing) {
          try {
            opened = openPairing(result.code);
          } catch {
            /* Keep the manual code available. */
          }
        }
        return { ...result, opened };
      }
      case "pending": {
        const { account, platform, comparison, confirmed } = await pendingClaim();
        return { account, platform, comparison, confirmed };
      }
      case "approve": {
        const { account, platform } = a;
        const expected = await pendingClaim();
        if (
          closed ||
          !expected.confirmed || !expected.comparison || expected.account !== account ||
          expected.platform !== platform ||
          a.comparison !== expected.comparison
        )
          throw Error("Pairing changed");
        const approval: z.infer<typeof saved> = {
          account,
          platform,
          accent: expected.accent, twoPhase:true,
          token: pending,
          privateKey: keys?.privateKey,
          deviceId,
        };
        const staged = { ...approval, unconfirmed: true as const };
        await vault.store(JSON.stringify(staged));
        if (closed) {
          await vault.store(null);
          throw Error("Session closed");
        }
        pair = staged;
        keys = undefined;
        pending = "";
        try {
          z.strictObject({ id: z.literal(deviceId) }).parse(
            await api("/approve", approval.token, { account, platform }),
          );
        } catch {
          // A lost acknowledgement may hide a committed approval. Keep its revocation key until resolved.
          const receipt = await api("/binding", approval.token)
            .then((value) => binding.parse(value)).catch(() => null);
          if (!receipt || receipt.bound) throw Error("Unconfirmed");
          await vault.store(null);
          pair = undefined;
          throw Error("Rejected");
        }
        await vault.store(JSON.stringify(approval));
        pair = approval;
        break;
      }
      case "rename": {
        if (!pair || pair.unconfirmed || shared.length) throw Error("Pause sharing before renaming");
        const next = { ...pair, nickname: a.nickname ?? undefined };
        await vault.store(JSON.stringify(next));
        pair = next;
        break;
      }
      case "disableKey":
      case "rotate":
        if (inventoryPin || !pair || pair.unconfirmed) throw Error();
        cancel();
        const nextKey = await changeAppKey(pair, vault, api, a.op === "rotate");
        if (nextKey) return { api: nextKey };
        break;
      case "start":
        if (
          !pair ||
          pair.unconfirmed ||
          (authorization && !pair.deviceId) ||
          (url.startsWith("https:") && !pair.privateKey) ||
          a.textModels?.some(m=>!a.models.includes(m)) ||
          a.models.length > a.limits.maxModels ||
          !a.models.every((m) => models.includes(m))
        )
          throw Error();
        pause();
        const paused = pauseRevision;
        const hidden = inventoryPin
          ? await hideModels(pair, a.models, inventoryPin, a.textModels)
          : undefined;
        await renew(pair, vault, api);
        if (closed || paused !== pauseRevision)
          throw Error("Sharing cancelled");
        shared = a.models; textModels = a.textModels ?? [];
        limit = a.limit;
        limits = a.limits;
        if (shared.some((model) => !remembered.includes(model)))
          engineStartup = false;
        remembered = shared;
        try {
          await localChoices()?.write(
            { models: shared, textModels, limit, limits },
            engineStartup,
          );
          preferenceWarning = "";
        } catch {
          preferenceWarning = `Sharing is active, but ${brand.name} could not save these choices for next time.`;
        }
        if (closed || paused !== pauseRevision)
          throw Error("Sharing cancelled");
        const activity = activityRevision;
        connection = connect(
          url,
          pair,
          shared,
          limit,
          { generate: engine.generate, relay:engine.relay },
          (s) => (state = s),
          (result, ms, stats) => {
            if (activity !== activityRevision) return;
            recent.unshift({
              ...stats,
              time: new Date().toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
                hourCycle: "h23",
              }),
              result,
              ms,
            });
            recent.length = Math.min(recent.length, policy.activityEntries);
          },
          limits,
          (remote) => {
            relayLimits = remote;
          },
          policy,
          authorization,
          hidden, textModels,
          () => {
            pause();
            tail = tail.then(() => clearPair(false)).catch(() => {
              preferenceWarning = "Revoked. Could not clear saved pairing. Retry disconnect.";
            });
          },
        );
        break;
      case "pause":
        pause();
        break;
      case "cancel":
        cancel();
        break;
      case "reset":
      case "revoke":
        pause();
        if (pair) {
          pair.unconfirmed = true;
          await vault.store(JSON.stringify(pair));
          await revokeBinding(pair, api);
        }
        if (pending) await revokeBinding({token:pending},api);
        if (a.op === "reset") {
          if (startup) {
            startup.set(false);
            login = startup.read();
            if (login !== false) throw Error("Startup still enabled");
          }
          await engine.local.clear();
          models = [];
          engines = [];
          modelStates = {};
          activityRevision++;
          recent.length = 0;
        }
        await clearPair(a.op === "reset");
        break;
      case "quit":
        pause();
        setTimeout(close, 100);
        break;
    }
    return snapshot();
  }
  // Serialize remote disconnects with local vault writes.
  let tail = Promise.resolve();
  function run(input: unknown) {
    const result = tail.then(() => execute(input));
    tail = result.then(() => {}, () => {});
    return result;
  }
  return { execute: run, close, pause, cancel, snapshot };
}
export type CueService = Awaited<ReturnType<typeof cueService>>;
