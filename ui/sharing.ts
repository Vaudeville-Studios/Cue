import type { Snapshot } from "../src/desktop/controls";
import { el } from "./elements";

function expand(open: boolean) {
  el("accountSettings").hidden = !open;
  el("accountToggle").setAttribute("aria-expanded", String(open));
  el("accountToggle").textContent = open ? "Hide account settings" : "Account settings";
}

export function guideSharing(data: Snapshot, paired: boolean, justPaired: boolean) {
  const toggle = el("accountToggle");
  if (toggle.hidden === paired) {
    toggle.hidden = !paired;
    expand(!paired);
    toggle.onclick = () => expand(el("accountSettings").hasAttribute("hidden"));
  }
  const step = el("shareStep");
  step.hidden = !paired;
  el("shareBar").hidden = el("sharing").hidden;
  if (!paired) return;
  const available = data.models.length > 0;
  const count = data.shared.length;
  const online = count && ["Online", "Generating"].includes(data.state);
  const paused = data.remembered.length > 0;
  const title = online ? "Connected \u00b7 " + count + (count === 1 ? " model shared" : " models shared")
    : count ? data.state
    : paused ? "Sharing paused" : "Paired \u00b7 One last step";
  const guide = online ? "Choose Cue in your chat's model picker."
    : count ? "Sharing has not started. Check your connection and the status above."
    : !available ? data.engines.length ? "Start your local model server and choose Scan again." : "Choose Add an engine and connect your local model server."
    : paused ? "Review your selection, then choose Share selected models to resume."
    : "Select a model below, then click Share selected models to make it available in chat.";
  if (el("shareTitle").textContent !== title) el("shareTitle").textContent = title;
  if (el("shareGuide").textContent !== guide) el("shareGuide").textContent = guide;
  if (justPaired) {
    step.focus({ preventScroll: true });
    (available ? step : el("local")).scrollIntoView({ block: "start" });
  }
}
