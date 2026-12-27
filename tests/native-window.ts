import { adapters } from "../src/desktop/engine";
import { isolatedDecoder } from "../src/desktop/decoder-process";
import { workerName } from "../src/desktop/worker-name";
import { RESOURCES_FOLDER } from "electrobun/main/paths";
import { join } from "node:path";
import { BrowserWindow } from "electrobun/main/browser-window";
import { quit } from "electrobun/main/utils";
import { controlWindow } from "../src/desktop/window-policy";
import { desktop } from "../src/desktop/desktop";

const workers = isolatedDecoder(join(RESOURCES_FOLDER, "app", workerName));
const timer = setTimeout(
  () => void workers.shutdown().finally(() => quit(1)),
  15000,
);
const app = await desktop(
  "",
  {
    load: async () => null,
    store: async () => {
      throw Error("Unexpected credential write");
    },
  },
  adapters(undefined, undefined, workers),
  {
    trayAvailable: () => {
      clearTimeout(timer);
      console.log("Cue native control scan received");
      setTimeout(() => {
        app.close();
        void workers.shutdown().finally(() => quit());
      }, 100);
      return false;
    },
  },
);
new BrowserWindow({
  ...controlWindow(app.url),
  hidden: true,
  title: "Cue control test",
});
