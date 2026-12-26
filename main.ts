import { windowIcon } from "./window-icon";
import { vault } from "./vault";
import { brand } from "./brand";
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
  const engines = adapters(undefined, policy);
  await engines.local.restore(vault("local-engines"));
  const tray = new Tray({
    title: brand.name,
    image:
      process.platform === "win32"
        ? join(RESOURCES_FOLDER, "app.ico")
        : "views://cue.png",
    template: false,
  });
  let shutdown: (() => void) | undefined;
  const app = await desktop(RELAY_ORIGIN, vault(RELAY_ORIGIN), engines, {
    policy,
    inventoryPin: INVENTORY_PUBLIC,
    generationKey: GENERATION_PUBLIC,
    port: brand.port,
    launcher: installedEngines(policy.launcherMs),
    startup: BuildConfig.getSync().isPackaged ? installedStartup() : undefined,
    preferencesDir: join(paths.userData, "choices"),
    openPairing: PAIRING_ORIGIN
      ? (code) => openExternal(PAIRING_ORIGIN + "/cue#" + code)
      : undefined,
    onClose: () => {
      shutdown?.();
      quit();
    },
    trayAvailable: () => tray.visible,
  });
  shutdown = attachShell(
    tray,
    () => {
      const window = new BrowserWindow({
        title: brand.name,
        url: app.url,
        sandbox: true,
        frame: { width: 1000, height: 780 },
      });
      if (process.platform === "win32")
        windowIcon(window.ptr, join(RESOURCES_FOLDER, "app.ico"));
      return window;
    },
    app,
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
