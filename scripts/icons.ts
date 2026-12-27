import { copyFileSync, mkdirSync } from "node:fs";

export function prepareIcons() {
  mkdirSync("dist", { recursive: true });
  copyFileSync("branding/cue.png", "dist/cue.png");
  if (process.platform !== "darwin") return;
  mkdirSync("dist/app.iconset", { recursive: true });
  for (const size of [16, 32, 128, 256, 512]) {
    for (const scale of [1, 2]) {
      const pixels = String(size * scale);
      const file = `dist/app.iconset/icon_${size}x${size}${scale === 2 ? "@2x" : ""}.png`;
      const result = Bun.spawnSync(
        [
          "/usr/bin/sips",
          "-z",
          pixels,
          pixels,
          "branding/cue-mac.png",
          "--out",
          file,
        ],
        { stderr: "inherit" },
      );
      if (!result.success) throw Error("Could not prepare " + file);
    }
  }
}
