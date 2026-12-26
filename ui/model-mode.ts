import { el } from "./elements";

export function textSelection() {
  return [
    ...el("models").querySelectorAll<HTMLInputElement>(
      'input:checked[data-mode="text"]',
    ),
  ].map((box) => box.value);
}
export function modelRow(
  label: HTMLLabelElement,
  box: HTMLInputElement,
  text: boolean,
  validate: () => void,
) {
  const row = document.createElement("div"),
    group = document.createElement("div");
  row.className = "model-row";
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", "Completion format for " + box.value);
  const buttons = ["Chat", "Text"].map((name) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = name;
    button.title =
      name === "Chat"
        ? "Send structured messages to /v1/chat/completions"
        : "Send a role-labeled transcript to /v1/completions";
    button.onclick = () => {
      select(name === "Text");
      validate();
    };
    return button;
  });
  function select(raw: boolean) {
    box.dataset.mode = raw ? "text" : "chat";
    buttons.forEach((button, i) =>
      button.setAttribute("aria-pressed", String(raw === (i === 1))),
    );
  }
  select(text);
  group.append(...buttons);
  row.append(label, group);
  return row;
}
