import { brand } from "./brand"; // Bind only local window and tray actions. No native SDK runs when imported by tests.
import type { BrowserWindow } from "electrobun/main/browser-window";
import type { Tray } from "electrobun/main/tray";
import type { desktop } from "./desktop";

type Window = Pick<
  BrowserWindow,
  "on" | "show" | "hide" | "activate" | "isMinimized" | "unminimize"
>;
type Service = Pick<
  Awaited<ReturnType<typeof desktop>>,
  "pause" | "cancel" | "close"
>;

export function attachShell(
  tray: Pick<Tray, "visible" | "on" | "setMenu">,
  create: () => Window,
  app: Service,
) {
  let current: Window | undefined;
  let quitting = false;
  function open() {
    if (quitting) return;
    if (current) {
      current.show();
      if (current.isMinimized()) current.unminimize();
      current.activate();
      return;
    }
    const window = create();
    current = window;
    window.on("will-close", (event) => {
      if (
        !quitting &&
        tray.visible &&
        event &&
        typeof event === "object" &&
        "response" in event
      ) {
        Object.assign(event, { response: { allow: false } });
        window.hide();
      }
    });
    window.on("close", () => {
      if (current !== window) return;
      current = undefined;
      if (!tray.visible && !quitting) app.close();
    });
  }
  const commands = [
    { label: `Open ${brand.name}`, run: open },
    { label: "Pause sharing", run: app.pause },
    { label: "Cancel generation", run: app.cancel },
    { label: `Quit ${brand.name}`, run: app.close },
  ];
  if (tray.visible) {
    try {
      tray.setMenu(
        commands.map(({ label }) => ({ type: "normal", label, action: label })),
      );
      tray.on("tray-clicked", (event) => {
        if (
          quitting ||
          !event ||
          typeof event !== "object" ||
          !("data" in event)
        )
          return;
        const data = event.data;
        if (!data || typeof data !== "object" || !("action" in data)) return;
        const command = commands.find((item) => item.label === data.action);
        if (command) queueMicrotask(command.run);
      });
    } catch {
      tray.visible = false;
    }
  }
  open();
  return () => {
    quitting = true;
  };
}
