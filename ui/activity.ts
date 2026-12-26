import type { Snapshot } from "../src/desktop/controls";
import { el } from "./elements";
import { engineLabel } from "../src/shared/catalog";
export function renderActivity(entries: Snapshot["recent"]) {
  const body = document.querySelector<HTMLTableSectionElement>("#recent")!;
  body.closest("table")!.hidden = !entries.length;
  el("idle").hidden = !!entries.length;
  body.replaceChildren();
  for (const { time, result, detail, ms, engine, waitMs, tps } of entries) {
    const row = body.insertRow();
    row.insertCell().textContent =
      time + (engine ? " / " + engineLabel(engine) : "");
    const status = document.createElement("span");
    status.dataset.result = result;
    status.textContent = result;
    const outcome = row.insertCell();
    outcome.append(status);
    if (detail) {
      const note = document.createElement("div");
      note.className = "engine-detail";
      note.textContent = detail;
      outcome.append(note);
    }
    row.insertCell().textContent = [
      ms < 1000 ? ms + " ms" : (ms / 1000).toFixed(2) + " s",
      waitMs ? waitMs + " ms waiting" : "",
      tps !== undefined ? tps.toFixed(1) + " tok/s" : "",
    ]
      .filter(Boolean)
      .join(" / ");
  }
}
