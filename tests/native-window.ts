import { BrowserWindow } from "electrobun/main/browser-window";
import { quit } from "electrobun/main/utils";
import { controlWindow } from "../src/desktop/window-policy";
import { desktop } from "../src/desktop/desktop";

const timer = setTimeout(() => quit(1), 15000);
const app = await desktop(
  "",
  {
    load: async () => null,
    store: async () => {
      throw Error("Unexpected credential write");
    },
  },
  undefined,
  {
    trayAvailable: () => {
      clearTimeout(timer);
      console.log("Cue native control scan received");
      setTimeout(() => {
        app.close();
        quit();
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
