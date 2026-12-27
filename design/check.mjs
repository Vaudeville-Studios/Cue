import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const brand = JSON.parse(
  readFileSync(
    new URL("../branding/brand.json", import.meta.url),
    "utf8",
  ).replace(/^\uFEFF/, ""),
);
const browser = await chromium.launch({ headless: true });
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 950 } });
  const errors = [];
  p.setDefaultTimeout(3000);
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("request", (r) => {
    if (!r.url().startsWith("file:")) errors.push(r.url());
  });
  const url = new URL("../dist/review/" + brand.name + ".html", import.meta.url)
    .href;
  for (const n of [16, 3, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 0]) {
    await p.goto(url + "#" + n);
    await p.reload();
    await p.waitForSelector('[data-page="' + n + '"][aria-current=true]');
    assert.equal(await p.locator("header #mark img").count(), 1);
    const rounded = await p.evaluate(() =>
      [
        ...document.querySelectorAll(
          "section, button, input, select, dialog, summary, label, #state, #engines .row, #engines span",
        ),
      ]
        .filter((el) =>
          [null, "::before", "::after"].some(
            (part) => getComputedStyle(el, part).borderRadius !== "0px",
          ),
        )
        .map((el) => el.id || el.localName),
    );
    assert.deepEqual(
      rounded,
      [],
      "Square edges on " + n + " / " + rounded.join(", "),
    );
    assert.equal(
      await p.innerText("[data-mark][aria-current=true] strong"),
      brand.mark,
    );
    if (n === 1) await p.waitForSelector("#approve");
    if (n === 11) { await p.click("#accountToggle"); await p.waitForSelector("#keys[open] #rotate"); }
    if (n === 7) { await p.click("#accountToggle"); await p.waitForSelector("#revoke"); }
    if (n < 3 || [7, 8, 9, 11].includes(n)) {
      assert.equal(
        await p.getByRole("checkbox").count(),
        n === 2 || n === 11 ? 2 : 0,
      );
      if (n !== 11) assert(await p.locator("#activity").isHidden());
      if ([0, 1, 2, 11].includes(n))
        await p.locator("main").screenshot({
          path:
            "dist/review/" +
            { 0: "Pair", 1: "Approve", 2: "Choose", 11: "Keys" }[n] +
            ".png",
        });
    }
    if (n === 3) {
      await p.waitForSelector("#recent tr");
      const box = await p.locator("#models input").first().boundingBox();
      assert.equal(box.width, box.height);
      await p.locator("main").screenshot({ path: "dist/review/Online.png" });
      assert.equal(await p.locator("#recent tr").count(), 2);
      assert.match(await p.innerText("#recent"), /12.36 s/);
      await p
        .locator("#activity")
        .screenshot({ path: "dist/review/Activity.png" });
    }
    if (n === 4) {
      await p.click("#cancel");
      await p.waitForSelector("#recent tr:nth-child(3)");
      assert.match(
        await p.locator("#recent tr").first().innerText(),
        /Cancelled/,
      );
    }
    if (n === 16)
      assert.equal(
        await p.locator("[data-mark] img").evaluateAll(async (images) => {
          await Promise.all(images.map((i) => i.decode()));
          return images.length;
        }),
        30,
      );
    if (n === 16)
      await p
        .locator("#orbitBoard")
        .screenshot({ path: "dist/review/Orbit-studies.png" });
    if (n === 7)
      await p.locator("main").screenshot({ path: "dist/review/Discovery.png" });
    if (n === 3 || n === 16)
      await p.screenshot({
        path: "dist/review/" + (n === 3 ? "Desktop" : "Logos") + ".png",
        fullPage: true,
      });
    if (n === 10) {
      await p.waitForSelector("#seconds");
      await p
        .locator("#local")
        .last()
        .screenshot({ path: "dist/review/Controls.png" });
    }
  }
  await p.click('[data-page="16"]');
  for (const id of [4, 5, 6, 7, 8, 9]) {
    const mark = p.locator('[data-mark="' + id + '"]');
    const d = await mark.locator("img").first().getAttribute("src");
    await mark.click();
    await p.waitForSelector('[data-mark="' + id + '"][aria-current=true]');
    await p.click("#return");
    await p.waitForSelector("#pause");
    assert.equal(await p.locator("#mark img").first().getAttribute("src"), d);
    await p.click('[data-page="16"]');
    await p.waitForSelector("#orbitBoard");
  }
  await p.click('[data-mark="1"]');
  await p.waitForSelector('[data-mark="1"][aria-current=true]');
  await p.click("#return");
  await p.waitForSelector("#pause");
  assert.equal(
    await p.locator("header #mark img").first().getAttribute("src"),
    await p.locator('[data-mark="1"] img').first().getAttribute("src"),
  );
  await p.click("#reset");
  await p.click("#pairBrowser");
  await p.click("#other button");
  await p.click("#approve");
  await p.check("#models input >> nth=0");
  await p.click("#start");
  await p.waitForSelector("#pause");
  await p.setViewportSize({ width: 360, height: 740 });
  assert(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await p.click("#pause");
  await p.waitForSelector("#servers");
  for (let i = 0; i < 10; i++) {
    await p.click("#servers summary");
    await p.selectOption("#serverChoices", "ollama");
    await p.click("#addInstance");
    await p.fill("#instanceId", "studio" + i);
    await p.fill("#serverPort", String(9100 + i));
    await p.click("#saveServer");
    await p.waitForSelector("#servers:not([open])");
  }
  assert.equal(await p.locator("#engines .row").count(), 12);
  for (const width of [360, 1280, 1914]) {
    await p.setViewportSize({ width, height: 740 });
    assert(
      await p.evaluate(() => {
        const engines = document.querySelector("#engines");
        const rows = [...engines.children].map((row) =>
          row.getBoundingClientRect(),
        );
        return (
          rows.every((row, i) => !i || row.top >= rows[i - 1].bottom) &&
          document.querySelector("#startup").getBoundingClientRect().top >=
            rows.at(-1).bottom &&
          document.documentElement.scrollWidth <= innerWidth &&
          document.documentElement.scrollHeight > innerHeight &&
          [...document.querySelectorAll("main *")].every(
            (el) =>
              el.scrollHeight <= el.clientHeight + 1 ||
              !["auto", "scroll"].includes(getComputedStyle(el).overflowY),
          )
        );
      }),
      "Expected one page scroll with a continuous engine list at " + width,
    );
  }
  assert.deepEqual(errors, []);
  console.log("17 states and offline pairing passed");
} finally {
  await browser.close();
}
