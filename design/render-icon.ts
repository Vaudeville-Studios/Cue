import { chromium } from "playwright";
import { logo, styles } from "../ui/identity";

export async function renderIcon(platform: NodeJS.Platform = process.platform) {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    async function render(path: string, pixels: number) {
      await page.setViewportSize({ width: pixels, height: pixels });
      await page.setContent(`<style>${styles}
        body { margin:0; background:var(--canvas); color:var(--paper) }
      </style>${logo(pixels)}`);
      const png = await page.locator("img").screenshot({ path });
      if (png.readUInt32BE(16) !== pixels || png.readUInt32BE(20) !== pixels)
        throw Error("Incorrect icon dimensions: " + path);
    }
    await render("dist/cue.png", 256);
    if (platform === "darwin") {
      for (const size of [16, 32, 128, 256, 512]) {
        for (const scale of [1, 2]) {
          const pixels = size * scale;
          await render(
            `dist/app.iconset/icon_${size}x${size}${scale === 2 ? "@2x" : ""}.png`,
            pixels,
          );
        }
      }
    }
  } finally {
    await browser.close();
  }
}
