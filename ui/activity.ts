import type { Snapshot } from "../controls";
import { el } from "./elements";
import { engineLabel } from "../catalog";
export function renderActivity(entries: Snapshot["recent"]) {
  const body = document.querySelector<HTMLTableSectionElement>("#recent")!;
  body.closest("table")!.hidden = !entries.length;
  el("idle").hidden = !!entries.length;
  body.replaceChildren();
  for (const { time, result, ms, engine, waitMs, tps } of entries) {
    const row = body.insertRow();
    row.insertCell().textContent =
      time + (engine ? " / " + engineLabel(engine) : "");
    const status = document.createElement("span");
    status.dataset.result = result;
    status.textContent = result;
    row.insertCell().append(status);
    row.insertCell().textContent = [
      ms < 1000 ? ms + " ms" : (ms / 1000).toFixed(2) + " s",
      waitMs ? waitMs + " ms waiting" : "",
      tps !== undefined ? tps.toFixed(1) + " tok/s" : "",
    ]
      .filter(Boolean)
      .join(" / ");
  }
}
