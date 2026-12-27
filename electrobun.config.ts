import { workerAsset } from "./src/desktop/worker-name";
import { version } from "./package.json";
import { brand } from "./src/shared/brand";
export default {
  app: {
    name: brand.name,
    identifier: brand.identifier,
    version: version.split("-")[0],
  },
  build: {
    bun: { entrypoint: "dist/main.js" },
    copy: {
      ["dist/" + workerAsset]: workerAsset,
      ...(process.platform === "win32"
        ? { "dist/windows-menu.js": "windows-menu.js" }
        : {}),
      "dist/cue.png": "views/cue.png",
      LICENSE: "LICENSE",
      "branding/fonts/LICENSE.txt": "font-license.txt",
    },
    mac: { icons: "dist/app.iconset" },
    win: { icon: "dist/cue.png" },
    linux: { icon: "dist/cue.png" },
  },
  scripts: process.platform === "win32" ? { postBuild: "scripts/windows-brand.ts" } : {},
  release: { updateAuthority: "none" },
  runtime: { exitOnLastWindowClosed: false, rpcTransport: "native" },
};
