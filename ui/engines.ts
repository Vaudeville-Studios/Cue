import type { Snapshot, Operation } from "../controls";
import {
  family,
  engineLabel,
  validEngine,
  catalog,
  engineNames,
  type Engine,
} from "../catalog";
import { el } from "./elements";
const port = el("serverPort") as HTMLInputElement,
  key = el("serverKey") as HTMLInputElement;
const tag = el("instanceId") as HTMLInputElement;
const target = () =>
  el("instanceLabel").hidden ? selected : family(selected) + "@" + tag.value;
let selected: Engine = "ollama";
export function readProfile() {
  const value = key.value;
  key.value = "";
  return {
    engine: target(),
    port: Number(port.value),
    key: value || undefined,
  };
}
export function renderEngines(
  data: Snapshot,
  act: (op: Operation, engine?: Engine) => Promise<void>,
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
    container.append(row);
  }
}
export function renderProfiles(
  data: Snapshot,
  act: (op: Operation, engine?: Engine) => Promise<void>,
) {
  const choices = el("serverChoices");
  choices.replaceChildren();
  function choose(engine: Engine) {
    selected = engine;
    el("instanceLabel").hidden = true;
    el("addInstance").hidden = false;
    tag.value = "";
    key.value = "";
    const active = data.engines.find((row) => row.name === engine);
    port.value = String(active?.port ?? catalog[family(engine)].port);
    el("removeServer").hidden = !active;
    for (const button of choices.children)
      button.setAttribute(
        "aria-pressed",
        String(button.id === "server-" + engine),
      );
    el("profileError").textContent = "";
  }
  for (const engine of new Set([
    ...engineNames,
    ...data.engines.map((e) => e.name),
  ])) {
    const button = document.createElement("button");
    button.id = "server-" + engine;
    button.textContent = engineLabel(engine);
    button.onclick = () => choose(engine);
    choices.append(button);
  }
  el("addInstance").onclick = () => {
    el("addInstance").hidden = true;
    el("instanceLabel").hidden = false;
    el("removeServer").hidden = true;
    port.value = "";
    key.value = "";
    tag.focus();
  };
  if (
    !engineNames.includes(selected) &&
    !data.engines.some((e) => e.name === selected)
  )
    selected = family(selected);
  choose(selected);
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
  el("removeServer").onclick = () => void act("remove", selected);
}
