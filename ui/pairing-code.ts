import { el } from "./elements";

export function pairingCode(platform: string, code: string) {
  const button = document.createElement("button");
  const digits = document.createElement("strong");
  const feedback = document.createElement("span");
  button.type = "button";
  button.setAttribute("aria-label", "Copy pairing code");
  feedback.setAttribute("role", "status");
  feedback.textContent = "Copy code";
  digits.textContent = code;
  button.append(platform + " / ", digits, feedback);
  button.onclick = async () => {
    try {
      await navigator.clipboard.writeText(code);
      feedback.textContent = "Copied";
    } catch {
      const range = document.createRange();
      range.selectNodeContents(digits);
      const selection = getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      feedback.textContent = "Select code and press Ctrl+C";
    }
    window.setTimeout(() => { feedback.textContent = "Copy code"; }, 2500);
  };
  el("code").replaceChildren(button);
}
