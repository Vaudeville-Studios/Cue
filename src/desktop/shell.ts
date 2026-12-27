import { brand } from "../shared/brand"; // Bind only local window and tray actions. No native SDK runs when imported by tests.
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
  tray: Pick<Tray, "visible" | "on" | "setMenu" | "remove">,
  create: () => Window,
  app: Service,
  popup?: () => Pick<
    Worker,
    "onmessage" | "onerror" | "postMessage" | "terminate"
  >,
) {
  let current: Window | undefined;
  let active: ReturnType<NonNullable<typeof popup>> | undefined;
  let quitting = false;
  function quit() {
    if (quitting) return;
    quitting = true;
    app.close();
  }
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
    window.on("close", () => {
      if (current !== window) return;
      current = undefined;
      quit();
    });
  }
  const commands = [
    { label: `Open ${brand.name}`, run: open },
    { label: "Hide window", run: () => current?.hide() },
    { label: "Pause sharing", run: app.pause },
    { label: "Cancel generation", run: app.cancel },
    { label: `Quit ${brand.name}`, run: quit },
  ];
  function select(action: unknown) {
    const command = commands.find((item) => item.label === action);
    if (command)
      queueMicrotask(() => {
        if (!quitting) command.run();
      });
  }
  if (tray.visible) {
    try {
      if (!popup)
        tray.setMenu(
          commands.map(({ label }) => ({
            type: "normal",
            label,
            action: label,
          })),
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
        if (!popup) return select(data.action);
        if (data.action !== "" || active) return;
        try {
          const menu = (active = popup());
          function finish(action?: unknown) {
            if (active !== menu) return;
            active = undefined;
            menu.terminate();
            if (action === null) open();
            else select(action);
          }
          menu.onmessage = (event) => finish(event.data);
          menu.onerror = () => finish(null);
          menu.postMessage(commands.map(({ label }) => label));
        } catch {
          active?.terminate();
          active = undefined;
          open();
        }
      });
    } catch {
      tray.remove();
    }
  }
  open();
  return () => {
    quitting = true;
    active?.terminate();
    active = undefined;
    if (tray.visible) tray.remove();
  };
}
