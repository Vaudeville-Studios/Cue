import { el } from "./elements";
import type { Snapshot } from "../src/desktop/controls";
export type Account = {
  account: string;
  platform: string;
  comparison: string;
  confirmed: boolean;
};
export function swatch(group: string) {
  const value = Number.parseInt(group, 16);
  return (
    "rgb(" +
    [
      Math.round(((value >> 11) * 255) / 31),
      Math.round((((value >> 5) & 63) * 255) / 63),
      Math.round(((value & 31) * 255) / 31),
    ].join(", ") +
    ")"
  );
}

export function showComparison(claim: Account | undefined, waiting: boolean) {
  el("approve").hidden = !claim?.confirmed;
  el("reject").hidden = !waiting;
  el("comparison").hidden = !claim;
  if (claim) el("code").textContent = "";
  if (el("groups").textContent === (claim?.comparison ?? "")) return;
  el("groups").textContent = claim?.comparison ?? "";
  el("accountId").textContent = claim?.account ?? "";
  el("swatches").replaceChildren(
    ...(claim?.comparison.split(" ") ?? []).map((group) => {
      const tile = document.createElement("span");
      tile.style.backgroundColor = swatch(group);
      return tile;
    }),
  );
}
export function headline(data: Snapshot, waiting: boolean, claim?: Account) {
  if (data.unconfirmed) return "Reconnect your account";
  if (data.shared.length)
    return data.state === "Generating" ? "Generating locally" : "Local models";

  if (!data.url) return "Discover local models";
  if (!data.account)
    return claim
      ? "Confirm your account"
      : waiting
        ? "Check your code"
        : "Pair this computer";
  if (!data.models.length) return "Find a local model";
  return data.remembered.length
    ? "Review saved models"
    : "Choose what to share";
}
