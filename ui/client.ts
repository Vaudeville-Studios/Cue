import {modelRow,textSelection} from "./model-mode";
import { headline, showComparison, type Account } from "./verification";
import { bindCaption } from "./caption";
import { renderComputer, nickname } from "./computer";
import { applyAccent } from "./theme";
import { pairingCode } from "./pairing-code";
import { engineLabel } from "../src/shared/catalog";
import { guideSharing } from "./sharing";
import { el, setText } from "./elements";
import { renderActivity } from "./activity";
import { renderProfiles, renderEngines, readProfile } from "./engines";
// Local controls only. Type imports disappear when embedding this module.
import type { Snapshot, Operation } from "../src/desktop/controls";
import type { z } from "zod";
import type { offer, claim as pending } from "../src/shared/protocol";
import {
  budgetKeys,
  defaults,
  effective,
  fields,
  pairingMinutes,
} from "../src/shared/limits";
const appName = el("appName").textContent!;
const limit = document.querySelector<HTMLInputElement>("#limit")!;
const input = (key: keyof typeof defaults) =>
  document.querySelector<HTMLInputElement>("#" + key)!;
function limits() {
  const values = { ...defaults };
  for (const key of budgetKeys) values[key] = input(key).valueAsNumber;
  return values;
}
const start = document.querySelector<HTMLButtonElement>("#start")!;
const auth = location.hash.slice(1) || sessionStorage.getItem("control");
if (auth) bindCaption(auth);
if (auth) sessionStorage.setItem("control", auth);
history.replaceState(null, "", "/");
let minutes: number = pairingMinutes;
let waiting = false,
  claim: Account | undefined,
  snapshot: Snapshot | undefined;
let queued: (() => void) | undefined;
let retryUntil = 0;
let edited = false, applying = false, shareError = "";
let busy = false,
  stopped = false,
  keyTimer: number | undefined;
function selection() {
  return [
    ...document.querySelectorAll<HTMLInputElement>("#models input:checked"),
  ].map((box) => box.value);
}
function validate() {
  document.querySelector<HTMLButtonElement>("#update")!.disabled = snapshot?.downloading !== false;
  setText("updateStatus", snapshot?.updateStatus ?? "");
  const selected = selection(), count = selected.length;
  const local = limits();
  const remote = snapshot?.relayLimits;
  const active = remote ? effective(local, remote) : local;
  const limited = budgetKeys.filter((k) => remote && local[k] > remote[k]);
  setText("effective", limited.length && remote
      ? "Effective after applying / " +
        limited
          .map(
            (k) =>
              fields[k] +
              " " +
              (Number.isFinite(active[k]) ? active[k] : "unset") +
              (local[k] > remote[k] ? " (relay limit)" : ""),
          )
          .join(" / ")
      : remote
        ? "Your limits fit this relay."
        : "Relay limits will appear when connected.");
  const maxModels = active.maxModels;
  const hint =
    !snapshot?.account || snapshot.unconfirmed
      ? "Connect a platform to share models."
      : !count
        ? "Select a model to share."
        : count > maxModels
          ? "Select up to " + maxModels + " models."
          : ![limit, ...budgetKeys.map(input)].every(
                (field) =>
                  field.validity.valid &&
                  Number.isSafeInteger(field.valueAsNumber),
              )
            ? "Enter a positive whole number for every limit."
            : "";
  const shared = snapshot?.shared ?? [];
  const text = textSelection();
  const changed = shared.some(m=>text.includes(m)!==(snapshot?.textModels??[]).includes(m)) || !shared.length || count !== shared.length || selected.some(m=>!shared.includes(m)) ||
    limit.valueAsNumber !== snapshot?.limit || budgetKeys.some(k=>local[k]!==snapshot?.limits[k]);
  const online = snapshot?.state==="Online" || snapshot?.state==="Generating";
  start.disabled = applying || !!hint || !changed;
  start.textContent = applying ? (shared.length ? "Applying changes..." : "Starting sharing...")
    : !changed ? (online ? "Sharing "+count+(count===1?" model":" models") : snapshot!.state)
    : shared.length ? "Apply changes" : "Share selected models";
  el("interrupt").hidden = !shared.length || !changed;
  setText("hint", applying ? "Updating sharing..." : shareError || hint || (!changed
    ? (online ? (snapshot?.preferenceWarning || "Changes applied. Sharing with a maximum of "+snapshot!.limit+" output tokens.") : "Waiting for a connection. "+snapshot!.state)
    : shared.length ? "Changes have not been applied." : count + " selected. Ready to share."));
}
function paired(data: Snapshot) {
  return !!data.account && !data.unconfirmed;
}
function list(data: Snapshot, reset: boolean) {
  if (reset) edited = false;
  const checked = edited
    ? selection()
    : data.shared.length
      ? data.shared
      : data.remembered;
  if (reset)
    for (const key of budgetKeys) input(key).value = String(data.limits[key]);
  if (reset) limit.value = String(data.limit);
  const models = el("models");
  const modes = new Set(data.textModels);
  if (!reset) for (const box of models.querySelectorAll<HTMLInputElement>("input[data-mode]"))
    box.dataset.mode==="text" ? modes.add(box.value) : modes.delete(box.value);
  models.replaceChildren();
  if (!paired(data)) return;
  for (const name of data.models) {
    const row = document.createElement("label"),
      box = document.createElement("input");
    box.type = "checkbox";
    box.value = name;
    box.checked = checked.includes(name);
    const label = document.createElement("span");
    const [engine, title] = modelParts(name);
    label.textContent = title;
    const badge = document.createElement("small");
    badge.textContent = [engine, data.modelStates?.[name]]
      .filter(Boolean)
      .join(" / ");
    row.append(box, label, badge);
    models.append(modelRow(row,box,modes.has(name),validate));
  }
  if (!data.models.length)
    models.textContent =
      "No local models found. Load a text model and scan again.";
}
type EngineName = Snapshot["engines"][number]["name"];
function modelParts(id: string) {
  const slash = id.indexOf("/");
  return [engineLabel(id.slice(0, slash)), id.slice(slash + 1)];
}
function render(data: Snapshot) {
  applyAccent(paired(data) ? data.accent : undefined);
  if (!snapshot || paired(snapshot) !== paired(data) || !!snapshot.shared.length !== !!data.shared.length ||
      JSON.stringify(snapshot.models) !== JSON.stringify(data.models) ||
      JSON.stringify(snapshot.engines) !== JSON.stringify(data.engines))
    renderEngines(data, act);
  const profiles = (rows: Snapshot["engines"]) =>
    JSON.stringify(rows.map(({ name, port }) => [name, port]));
  if (!snapshot || profiles(snapshot.engines) !== profiles(data.engines))
    renderProfiles(data, act);
  setText("workload", data.counts
    ? data.counts.active + " running / " + data.counts.waiting + " waiting"
    : "");
  el("servers").hidden = !!data.shared.length;
  const reset =
    !snapshot ||
    snapshot.account !== data.account ||
    paired(snapshot) !== paired(data);
  if (
    reset ||
    JSON.stringify(snapshot?.modelStates) !==
      JSON.stringify(data.modelStates) ||
    snapshot?.models.join("\n") !== data.models.join("\n")
  )
    list(data, reset);
  if (!snapshot && data.engineStartup && data.engines.some((e) => e.canStart))
    retryUntil = Date.now() + data.launcherMs;
  if (JSON.stringify(snapshot?.recent) !== JSON.stringify(data.recent))
    renderActivity(data.recent);
  renderComputer(data, waiting, snapshot);
  const justPaired = !!snapshot && !paired(snapshot) && paired(data);
  snapshot = data;
  if (data.account) {
    waiting = false;
    claim = undefined;
    el("code").textContent = "";
  }
  setText("account", data.account
    ? data.platform + " / " + data.account
    : claim
      ? claim.confirmed
        ? claim.platform + " confirmed. Approve only if all four colors and your account match. Use Show codes for an exact check."
        : "Check the colors in order and your account ID. Choose Codes match in " + claim.platform + " first. Cancel if anything differs."
      : waiting
        ? "Enter this code on the Cue pairing page within " +
          minutes +
          " minutes."
        : data.browserPairing
          ? "Pair here in your browser, or use a code on another device."
          : "Get a code to connect this computer.");
  el("pair").hidden = !!data.account;
  el("pairBrowser").hidden =
    !!data.account || !data.browserPairing || waiting;
  setText("preferences", data.preferenceWarning);
  setText("pair", waiting
    ? "Replace pairing code"
    : "Get pairing code");
  showComparison(claim,waiting);
  el("revoke").hidden = !data.account;
  el("disableKey").hidden = !data.appEnabled && !data.appCleanup;
  el("keyWarningState").hidden = !data.appCleanup;
  el("rotate").hidden = !!data.appCleanup;
  if (data.appCleanup) el("api").textContent = "";
  el("keys").hidden = !!data.privateMode || !data.account || data.unconfirmed;
  if (data.unconfirmed)
    el("account").textContent =
      "Pairing could not be confirmed. Disconnect and revoke, then request a new code.";
  if (!data.account) el("api").textContent = "";
  setText("closing", data.trayAvailable
    ? `Minimize to keep sharing. Closing this window stops ${appName}.`
    : `System tray unavailable. Closing the window stops ${appName}.`);
  el("engineStartup").hidden = data.engineStartup === undefined;
  el("engineStartup").setAttribute(
    "aria-pressed",
    String(!!data.engineStartup),
  );
  setText("engineStartup", `Start saved engines when ${appName} opens / ` +
    (data.engineStartup ? "On" : "Off"));
  el("startup").hidden = data.startup === undefined;
  el("startup").setAttribute("aria-pressed", String(!!data.startup));
  setText("startup", data.startup
    ? "Open at Windows sign-in / On"
    : "Open at Windows sign-in / Off");
  setText("headline", headline(data,waiting,claim));
  setText("platform", data.account
    ? data.unconfirmed ? "Verification required" : "Connected account"
    : "Connect an account");
  const status =
    !data.account && data.state === "Paused"
      ? "Not paired"
      : paired(data) && data.state === "Paused" && !data.remembered.length ? "Paired" : data.state;
  if (el("state").textContent !== status) el("state").textContent = status;
  el("state").dataset.active = String(
    ["Online", "Generating"].includes(status),
  );
  const connected = paired(data);
  setText("modelTitle", connected && data.models.length ? "Choose models" : "Local engines");
  el("models").hidden = !data.engines.length || !connected;
  el("help").hidden = !connected || !data.models.length;
  el("activity").hidden =
    !connected || (!data.shared.length && !data.recent.length);
  const page = el("relay").dataset.page;
  setText("relay", page?.startsWith("https") ? decodeURIComponent(page) : data.url);

  setText("shared", data.shared.length
    ? "Enabled for " +
      data.shared.map((id) => modelParts(id).join(" / ")).join(", ") +
      " / " +
      data.limit +
      " tokens"
    : !data.account
      ? claim
        ? "Verify the account below before granting access."
        : waiting
          ? "Finish pairing on the Cue pairing page."
          : "After pairing, choose which models to share."
      : !data.models.length
        ? "Start a local engine to find your models."
        : data.unconfirmed
          ? "Finish reconnecting before sharing."
          : data.remembered.length
            ? "Sharing is paused. Review your saved selection before resuming."
            : "Select a model and choose Share selected models.");
  el("pause").hidden = !data.shared.length;
  el("cancel").hidden = data.state !== "Generating";
  el("sharing").hidden =
    !connected || (!data.models.length && !data.shared.length);
  guideSharing(data, connected, justPaired);
  validate();
}
async function request<T>(op: Operation, fields: object = {}): Promise<T> {
  const headers = new Headers({ Authorization: "Bearer " + auth });
  if (op === "pause" || op === "cancel" || op === "quit") headers.set("X-Stop", op);
  const r = await fetch("/", {
    method: "POST",
    headers,
    body: JSON.stringify({ op, ...fields }),
  });
  if (!r.ok) throw Error();
  return r.json() as Promise<T>;
}
async function act(
  op: Operation,
  engine?: EngineName,
  pauseRevision = snapshot?.pauseRevision,
) {
  if (stopped) return;
  if (op === "pause" || op === "cancel") {
    if (op === "pause") queued = undefined;
    try {
      await request(op);
      await act("status");
    } catch {
      el("err").textContent = `Could not stop. Check the ${appName} process.`;
    }
    return;
  }
  if (busy && op !== "quit") {
    if (op !== "status" && !queued)
      queued = () => void act(op, engine, pauseRevision);
    return;
  }
  busy = true;
  if (op==="start") { applying=true; shareError=""; validate(); }
  const controls = op === "status" ? [] : document.querySelectorAll<HTMLButtonElement | HTMLSelectElement>(
    "#serverChoices:enabled, button:enabled:not(#caption button):not(#pause):not(#cancel):not(dialog button)",
  );
  if (op !== "status") {
    el("err").textContent = "";
    controls.forEach((b) => (b.disabled = true));
  }
  try {
    if (op === "disableKey") el("api").textContent = "";
    if (op === "rotate") {
      const result = await request<{ api: string }>(op);
      el("api").textContent = result.api;
      el("disableKey").hidden = false;
      clearTimeout(keyTimer);
      keyTimer = window.setTimeout(() => (el("api").textContent = ""), 30000);
      return;
    }
    if (op === "pair" || op === "pairBrowser") {
      waiting = false;
      claim = undefined;
      el("approve").hidden = true;
      el("code").textContent = "";
      const result = await request<z.infer<typeof offer> & { opened: boolean }>(
        op,
      );
      if (op === "pairBrowser" && !result.opened)
        el("err").textContent =
          "Could not open your browser. Enter the code manually in Local Models.";
      minutes = result.minutes;
      waiting = true;
      pairingCode(result.platform, result.code);
      op = "status";
    }
    function payload() {
      switch (op) {
        case "startup":
        case "engineStartup":
          return { enabled: !snapshot?.[op] };
        case "rename": return {nickname: nickname.value.trim() || null};
        case "configure":
          return { profile: readProfile() };
        case "launch":
        case "remove":
          return { engine };
        case "reset": return {confirm:"erase"};
        case "approve":
          return claim;
        case "start":
          return {
            pauseRevision,
            models: selection(), textModels:textSelection(),
            limits: limits(),
            limit: limit.valueAsNumber,
          };
        default:
          return {};
      }
    }
    const data = await request<Snapshot>(op, payload());
    if (op === "revoke") shareError="";
    if (op === "reset") { location.reload(); return; }
    if (op === "revoke") { waiting = false; claim = undefined; el("code").textContent = ""; }
    if (op === "configure" || op === "remove") {
      snapshot = undefined;
      (el("servers") as HTMLDetailsElement).open = false;
    }
    if (op === "launch") retryUntil = Date.now() + data.launcherMs;
    if (op === "quit") {
      stopped = true;
      clearTimeout(keyTimer);
      clearInterval(timer);
      sessionStorage.removeItem("control");
      document.body.textContent = `${appName} stopped.`;
      return;
    }
    if (waiting && !data.account) {
      try {
        const p = await request<z.infer<typeof pending>>("pending");
        if (p.account !== null && p.comparison)
          claim = {
            platform: p.platform,
            account: p.account,
            comparison: p.comparison, confirmed:p.confirmed,
          };
      } catch {
        waiting = false; claim = undefined;
        el("code").textContent = "Code expired or unavailable. Choose Get pairing code to try again.";
      }
    }
    if (op !== "status" || waiting || claim || JSON.stringify(data) !== JSON.stringify(snapshot)) {
      // A status refresh can resize activity and sharing above the user's settings.
      const settings = el("startupSettings");
      const top = settings.getBoundingClientRect().top;
      const keep = op === "status" && scrollY > 0 && top < innerHeight && !waiting;
      render(data);
      if (keep) window.scrollBy(0, settings.getBoundingClientRect().top - top);
    }
    if (el("err").dataset.poll === "true") el("err").textContent = "";
  } catch {
    el("err").dataset.poll = String(op === "status");
    el("err").textContent =
      op === "reset" || op === "revoke" ? "Disconnect incomplete. Check your connection and credential store, then retry." : op === "rename"
        ? "Could not save the name. Pause sharing and use up to 32 letters, numbers, spaces, periods, underscores or hyphens. Start with a letter or number."
        : op === "status"
        ? `Lost contact with ${appName}. Reopen ${appName} if it stopped.`
        : op === "pair" || op === "pairBrowser"
          ? "Could not request a pairing code. Check your connection and try again. If this continues, pairing may be paused."
        : op === "approve"
          ? "Approval failed. Check your connection and request a new code on both screens."
        : op === "configure" || op === "remove"
          ? "Could not save engine settings. Pause sharing and check your system credential store."
          : op === "startup"
            ? "Windows could not update the sign-in setting. Check your startup apps."
            : op === "launch"
              ? "Could not start this engine. Open it manually and scan again."
              : op === "start"
                ? "Could not share. Scan again and check your selection."
                : "Could not " +
                  op +
                  `. Check ${appName} and the platform connection.`;
    if (op==="start") shareError=el("err").textContent ?? "";
  } finally {
    applying=false;
    busy = false;
    controls.forEach((b) => (b.disabled = false));
    if (!stopped && op !== "status") validate();
    if (queued) {
      const next = queued;
      queued = undefined;
      next();
    }
  }
}
for (const op of [
  "update",
  "pair",
  "pairBrowser",
  "startup",
  "engineStartup",
  "approve",
  "disableKey",
  "revoke",
  "scan",
  "start",
  "quit",
  "cancel",
  "pause",
] as const) {
  el(op).onclick = () => void act(op);
}
el("nameForm").onsubmit = (event) => { event.preventDefault(); void act("rename"); };
el("reject").onclick = () => void act("revoke");
const resetDialog = document.querySelector<HTMLDialogElement>("#resetDialog")!;
el("resetCue").onclick = () => { resetDialog.returnValue = ""; resetDialog.showModal(); };
resetDialog.onclose = () => { if (resetDialog.returnValue === "erase") void act("reset"); };
const keyDialog = document.querySelector<HTMLDialogElement>("#keyDialog")!;
el("rotate").onclick = () => {
  keyDialog.returnValue = "";
  keyDialog.showModal();
};
keyDialog.onclose = () => {
  if (keyDialog.returnValue === "create") void act("rotate");
};
for (const button of document.querySelectorAll<HTMLButtonElement>(
  "[data-step]",
)) {
  const field = button.parentElement!.querySelector("input")!;
  button.onclick = () => {
    field.stepUp(Number(button.dataset.step));
    validate();
  };
}
el("models").onchange = () => {
  edited = true;
  validate();
};
for (const key of budgetKeys) input(key).oninput = validate;
limit.oninput = validate;
document.addEventListener("visibilitychange", () => {
  if (document.hidden) el("api").textContent = "";
  else void act("status");
});
const timer = setInterval(() => {
  if (!document.hidden && !busy)
    void act(Date.now() < retryUntil && !waiting ? "scan" : "status");
}, 2000);
void act("scan");
