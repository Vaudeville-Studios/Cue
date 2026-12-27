import { controlWindow } from "./window-policy";
import { workerName } from "./worker-name";
import { isolatedDecoder } from "./decoder-process";
import { windowIcon } from "./window-icon";
import { vault } from "./vault";
import { brand } from "../shared/brand";
// Electrobun runs the control window separately from the local inference service.
import { BuildConfig } from "electrobun/main/build-config";
import { installedStartup } from "./startup";
import { BrowserWindow } from "electrobun/main/browser-window";
import { Tray } from "electrobun/main/tray";
import { RESOURCES_FOLDER } from "electrobun/main/paths";
import {
  paths,
  openExternal,
  quit,
  showMessageBox,
} from "electrobun/main/utils";
import { join } from "node:path";
import { readDesktopPolicy } from "./desktop-policy";
import { desktop } from "./desktop";
import { installedEngines } from "./engine-launch";
import { adapters } from "./engine";
import { attachShell } from "./shell";
declare const INVENTORY_PUBLIC: string;
declare const GENERATION_PUBLIC: string;
declare const RELAY_ORIGIN: string;
declare const PAIRING_ORIGIN: string;

async function launch() {
  const policy = readDesktopPolicy(paths.userData);
  const workers = isolatedDecoder(join(RESOURCES_FOLDER, "app", workerName));
  const engines = adapters(undefined, policy, workers);
  await engines.local.restore(vault("local-engines"));
  const tray = new Tray({
    title: brand.name,
    image:
      process.platform === "win32"
        ? join(RESOURCES_FOLDER, "app.ico")
        : "views://cue.png",
    template: false,
  });
  const pairingPage = PAIRING_ORIGIN && PAIRING_ORIGIN + "/cue";
  const windows = process.platform === "win32";
  let frame: BrowserWindow | undefined;
  let shutdown: (() => void) | undefined;
  const app = await desktop(RELAY_ORIGIN, vault(RELAY_ORIGIN), engines, {
    policy,
    inventoryPin: INVENTORY_PUBLIC,
    generationKey: GENERATION_PUBLIC,
    port: brand.port,
    launcher: installedEngines(policy.launcherMs),
    startup: BuildConfig.getSync().isPackaged ? installedStartup() : undefined,
    preferencesDir: join(paths.userData, "choices"),
    windowAction: windows
      ? (name) => {
          if (!frame) return;
          if (name === "minimize") frame.minimize();
          else if (frame.isMaximized()) frame.unmaximize();
          else frame.maximize();
        }
      : undefined,
    pairingPage,
    openPairing: pairingPage
      ? (code) => openExternal(pairingPage + "#" + code)
      : undefined,
    onClose: () => {
      try {
        shutdown?.();
      } finally {
        void Promise.race([workers.shutdown(), Bun.sleep(2000)]).finally(() => quit());
      }
    },
    trayAvailable: () => tray.visible,
  });
  shutdown = attachShell(
    tray,
    () => {
      const window = new BrowserWindow({
        title: brand.name,
        ...controlWindow(app.url),
        titleBarStyle: windows ? "hiddenInset" : "default",
        frame: { width: 1000, height: 780 },
      });
      frame = window;
      if (windows) windowIcon(window.ptr, join(RESOURCES_FOLDER, "app.ico"));
      return window;
    },
    app,
    windows
      ? () => new Worker(join(RESOURCES_FOLDER, "app", "windows-menu.js"))
      : undefined,
  );
}
try {
  await launch();
} catch {
  await showMessageBox({
    type: "error",
    title: `${brand.name} could not start`,
    message: `Check whether ${brand.name} is already in your tray and whether your credential store is unlocked. Check limits.json in ${brand.name} application data if you edited it.`,
  });
  quit(1);
}
