import type { Snapshot, Operation } from "../src/desktop/controls";
import {
  family,
  engineLabel,
  validEngine,
  catalog,
  engineNames,
  type Engine,
} from "../src/shared/catalog";
import { el } from "./elements";
const port = el("serverPort") as HTMLInputElement,
  key = el("serverKey") as HTMLInputElement;
const tag = el("instanceId") as HTMLInputElement;
const target = () =>
  el("instanceLabel").hidden ? selected : family(selected) + "@" + tag.value;
let selected: Engine = "";
export function readProfile() {
  const value = key.value;
  key.value = "";
  return {
    engine: target(),
    port: Number(port.value),
    key: value || undefined,
  };
}
type Action = (op: Operation, engine?: Engine) => Promise<void>;
function confirmRemoval(name: Engine, address: number, act: Action) {
  const dialog = el("deleteEngineDialog") as HTMLDialogElement;
  el("deleteEngineTarget").textContent = engineLabel(name) + " / 127.0.0.1:" + address;
  dialog.returnValue = "";
  dialog.onclose = () => {
    if (dialog.returnValue === "remove") void act("remove", name);
  };
  dialog.showModal();
}
export function renderEngines(
  data: Snapshot,
  act: Action,
) {
  const container = el("engines");
  container.replaceChildren();
  for (const {
    name,
    port: address,
    latencyMs,
    state,
    canStart,
  } of data.engines) {
    const row = document.createElement("div");
    row.className = "row";
    row.dataset.engine = state;
    const text = document.createElement("span");
    const labels = {
      ready: "Models available",
      empty: "Running, no local models",
      offline: "Offline",
      auth: "Check the local API key",
      route: "Check the port and /v1 API",
      timeout: "Timed out. Scan again",
      isolation: "Cue’s isolated worker could not start. Check your Cue installation.",
      unavailable: "Check local API access",
    };
    text.textContent = engineLabel(name) + " / " + labels[state];
    const host = document.createElement("small");
    host.textContent =
      "127.0.0.1:" +
      address +
      (latencyMs !== undefined ? " / scan " + latencyMs + " ms" : "");
    row.append(text, host);
    if (canStart) {
      const button = document.createElement("button");
      button.textContent = "Start " + engineLabel(name);
      button.onclick = () => void act("launch", name);
      row.append(button);
    }
    const tools = (el("engineTools") as HTMLTemplateElement).content.cloneNode(true) as DocumentFragment;
    for (const button of tools.querySelectorAll("button")) {
      const action = button.dataset.action;
      const title = action + " " + engineLabel(name);
      button.setAttribute("aria-label", title);
      button.disabled = !!data.shared.length;
      button.title = button.disabled ? "Pause sharing to manage connections" : title;
      button.onclick = () => {
        if (action === "Delete") return confirmRemoval(name, address, act);
        const choices = el("serverChoices") as HTMLSelectElement;
        choices.value = name;
        choices.dispatchEvent(new Event("change"));
        (el("servers") as HTMLDetailsElement).open = true;
        port.focus();
        port.select();
      };
    }
    row.append(tools);
    container.append(row);
    if (data.account && !data.unconfirmed) continue;
    const list = document.createElement("ul");
    list.setAttribute("aria-label", engineLabel(name) + " models");
    for (const id of data.models) {
      if (!id.startsWith(name + "/")) continue;
      const item = document.createElement("li");
      item.textContent = id.slice(name.length + 1);
      list.append(item);
    }
    if (list.childElementCount) container.append(list);
  }
}
export function renderProfiles(
  data: Snapshot,
  act: Action,
) {
  el("scan").hidden = !data.engines.length;
  el("engineAction").textContent = data.engines.length ? "Manage local engines" : "Add an engine";
  const choices = el("serverChoices") as HTMLSelectElement;
  choices.replaceChildren(new Option("Choose an engine", ""));
  const saved = data.engines.map(e => e.name);
  for (const name of [...saved, ...engineNames.filter(n => !saved.includes(n))])
    choices.add(new Option(engineLabel(name), name));
  choices.onchange = () => choose(choices.value);
  function choose(engine: Engine) {
    selected = engine;
    choices.value = engine;
    el("serverFields").hidden = !engine;
    el("instanceLabel").hidden = true;
    el("addInstance").hidden = !engine;
    tag.value = "";
    key.value = "";
    const active = data.engines.find((row) => row.name === engine);
    port.value = engine ? String(active?.port ?? catalog[family(engine)].port ?? "") : "";
    el("removeServer").hidden = !active;
    el("keyHint").hidden = !active;
    el("profileError").textContent = "";
  }
  el("addInstance").onclick = () => {
    choose(selected);
    el("keyHint").hidden = true;
    el("addInstance").hidden = true;
    el("instanceLabel").hidden = false;
    el("removeServer").hidden = true;
    port.value = "";
    tag.focus();
  };
  choose(saved.includes(selected) ? selected : "");
  el("saveServer").onclick = () => {
    if (
      !validEngine(target()) ||
      (!el("instanceLabel").hidden &&
        data.engines.some((row) => row.name === target()))
    ) {
      el("profileError").textContent = "Choose a unique lowercase instance ID.";
      return;
    }
    if (
      !/^[0-9]+$/.test(port.value) ||
      Number(port.value) < 1 ||
      Number(port.value) > 65535
    )
      el("profileError").textContent = "Enter a port from 1 to 65535.";
    else if (
      data.engines.some(
        (row) => row.name !== target() && row.port === Number(port.value),
      )
    )
      el("profileError").textContent = "Another engine already uses this port.";
    else void act("configure");
  };
  el("removeServer").onclick = () => {
    const entry = data.engines.find(row => row.name === selected);
    if (entry) confirmRemoval(entry.name, entry.port, act);
  };
}
