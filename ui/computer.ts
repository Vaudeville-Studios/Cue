import type { Snapshot } from "../src/desktop/controls";
import { el } from "./elements";

export const nickname = document.querySelector<HTMLInputElement>("#nickname")!;
export function renderComputer(
  data: Snapshot,
  waiting: boolean,
  previous?: Snapshot,
) {
  const show = !!data.account || waiting;
  el("computer").textContent = show ? (data.nickname ?? data.name) : "";
  el("computerInfo").hidden = !show;
  el("studioName").textContent = "Computer: " + data.name;
  el("nameForm").hidden = !data.account || data.unconfirmed;
  if (
    previous?.account !== data.account ||
    previous?.nickname !== data.nickname ||
    previous?.name !== data.name
  )
    nickname.value = data.nickname ?? "";
  nickname.placeholder = data.name;
  nickname.disabled = !!data.shared.length;
  el("rename").hidden = nickname.disabled;
  el("nameHelp").textContent = nickname.disabled
    ? "Pause sharing to rename this computer."
    : data.privateMode
      ? "Shown in RoleCall while sharing. Clear the name to use the Studio ID."
      : "Shown in Cue. Clear the name to use the Studio ID.";
}
