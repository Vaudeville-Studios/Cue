import { IsolationUnavailable } from "./service";
declare const WINDOWS_MENU: string;
import { UnsafeStorage } from "./host-files";
import { controlWindow } from "./window-policy";
import { workerName } from "./worker-name";
import { isolatedDecoder } from "./decoder-process";
import { windowIcon } from "./window-icon";
import { vaults } from "./vault";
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
import { adapters } from "./engine";
import { attachShell } from "./shell";
declare const INVENTORY_PUBLIC: string;
declare const GENERATION_PUBLIC: string;
declare const RELAY_ORIGIN: string;
declare const PAIRING_ORIGIN: string;

const workers = isolatedDecoder(join(RESOURCES_FOLDER, "app", workerName));
async function launch() {
  const policy = readDesktopPolicy(paths.userData);
  const engines = adapters(undefined, policy, workers);
  const store = vaults("desktop");
  await engines.local.restore(store.engines);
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
  const menu = windows
    ? URL.createObjectURL(new Blob([WINDOWS_MENU], { type: "text/javascript" }))
    : undefined;
  let frame: BrowserWindow | undefined;
  let shutdown: (() => void) | undefined;
  const app = await desktop(RELAY_ORIGIN, store.pair, engines, {
    policy,
    inventoryPin: INVENTORY_PUBLIC,
    generationKey: GENERATION_PUBLIC,
    port: brand.port,
    startup: BuildConfig.getSync().isPackaged ? installedStartup() : undefined,
    updateDirectory: join(paths.userData, "updates"),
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
        if (menu) URL.revokeObjectURL(menu);
        shutdown?.();
      } finally {
        void Promise.race([workers.shutdown(), Bun.sleep(2000)]).finally(() =>
          quit(),
        );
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
    menu ? () => new Worker(menu) : undefined,
  );
}
try {
  await launch();
} catch (error) {
  await workers.shutdown();
  await showMessageBox({
    type: "error",
    title: `${brand.name} could not start`,
    message:
      error instanceof UnsafeStorage || error instanceof IsolationUnavailable
        ? error.message
        : `Check whether ${brand.name} is already in your tray and whether your credential store is unlocked. Check limits.json in ${brand.name} application data if you edited it.`,
  });
  quit(1);
}
