import { chromium } from "playwright";
import { logo, styles } from "../ui/identity";

async function renderIcon() {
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
    await render("branding/cue.png", 256);
    await render("branding/cue-mac.png", 1024);
  } finally {
    await browser.close();
  }
}

await renderIcon();
