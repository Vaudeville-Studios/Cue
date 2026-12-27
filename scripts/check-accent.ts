import type { Page } from "playwright";
import assert from "node:assert/strict";

// A slow browser can finish the transition while other approval checks run.
export async function observeAccent(
  page: Page,
  original: unknown,
  accent: string,
) {
  await page.evaluate(`{
    const root = document.documentElement;
    const observer = new MutationObserver(() => {
      const value = getComputedStyle(root).getPropertyValue("--brand").trim();
      if (value !== ${JSON.stringify(original)} && value !== ${JSON.stringify(accent)}) {
        root.dataset.intermediateAccent = value;
        observer.disconnect();
      }
    });
    observer.observe(root, { attributes: true, attributeFilter: ["style"] });
  }`);

  return async () => {
    await page.waitForSelector("html[data-tinted]");
    await page.waitForSelector("html[data-intermediate-accent]");
    const intermediate = await page.getAttribute(
      "html",
      "data-intermediate-accent",
    );
    assert.notEqual(intermediate, original);
    assert.notEqual(intermediate, accent);
  };
}
