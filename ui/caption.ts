import { el } from "./elements";

export function bindCaption(auth: string) {
  if (!document.body.classList.contains("native")) return;
  const send = async (name: "minimize" | "maximize") => {
    try {
      const r = await fetch("/", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + auth,
          "X-Window": name,
        },
      });
      if (!r.ok) throw Error();
    } catch {
      el("err").textContent =
        "Window controls unavailable. Use Alt+F4 to close.";
    }
  };
  el("minimize").onclick = () => void send("minimize");
  el("maximize").onclick = () => void send("maximize");
}
