import { observeAccent } from "./check-accent";
import { catalog } from "../src/shared/catalog";
import { brand } from "../src/shared/brand";
import {
  readFileSync,
  writeFileSync,
  mkdtempSync,
  rmSync,
  readdirSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, webkit } from "playwright";
import { defaults, defaultOutput } from "../src/shared/limits";
import { desktop } from "../src/desktop/desktop";
import { gateway } from "../src/relay/gateway";
import { fixture } from "./fixture";
import { adapters } from "../tests/test-engines";
import assert from "node:assert/strict";
const renderer = process.argv.includes("--webkit") ? webkit : chromium;
const browser = await renderer.launch({ headless: true });
const key = fixture(),
  g = gateway(":memory:", "RoleCall", key.trust, 0, {
    privateMode: false,
    limits: { ...defaults, parallel: 2 },
  });
let running = false,
  login = false;
const engine = adapters(
  Object.assign(
    async (url: Parameters<typeof fetch>[0]) => {
      if (!running && String(url).includes(":11434"))
        throw Object.assign(Error("offline"), { code: "ConnectionRefused" });
      if (String(url).includes(":8081"))
        return new Response(null, { status: 401 });
      return Response.json({ data: [{ id: "test-chat" }] });
    },
    {
      preconnect: fetch.preconnect,
    },
  ),
);
const preferencesDir = mkdtempSync(join(tmpdir(), "cue-ui-"));
let value: string | null = null,
  openedCode = "";
let savedProfiles:string|null = null;
await engine.local.restore({ load: async () => savedProfiles, store: async value => {savedProfiles = value;} });
function launch() {
  return desktop(
    g.url,
    {
      load: async () => value,
      store: async (v) => {
        value = v;
      },
    },
    engine,
    {
      preferencesDir,
      pairingPage: "https://example.org/cue",
      windowAction: renderer === chromium ? (name) => chromeActions.push(name) : undefined,
      startup: {
        read: () => login,
        set: (v) => {
          login = v;
        },
      },
      launcher: {
        available: () => true,
        start: (name) => {
          assert.equal(name, "ollama");
          running = true;
        },
        close: () => {},
      },
      openPairing(code) {
        openedCode = code;
        return true;
      },
    },
  );
}
const chromeActions: string[] = [];
let app = await launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1040, height: 900 },
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(5500);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(app.url);
  await page.getByText("Downloads unavailable in this build.").waitFor();
  assert.ok(await page.locator("#update").isDisabled());
  assert.equal(await page.innerText("#computer"), "");
  assert.equal(await page.innerText("#relay"), "https://example.org/cue");
  if (renderer === chromium) {
    for (const selector of ["#minimize", "#maximize"])
      await Promise.all([
        page.waitForResponse(
          (r) => r.status() === 204 && !!r.request().headers()["x-window"],
        ),
        page.click(selector),
      ]);
    assert.deepEqual(chromeActions, ["minimize", "maximize"]);
    for (const [target, region] of [["header", "drag"], ["#maximize", "no-drag"]])
      assert.equal(await page.evaluate('getComputedStyle(document.querySelector("' + target + '")).getPropertyValue("-webkit-app-region")'), region);
  } else {
    // WebKit hosts use the OS title bar instead of WebView2 drag regions.
    for (const selector of ["#minimize", "#maximize"])
      assert.equal(await page.locator(selector).isVisible(), false);
    assert.deepEqual(chromeActions, []);
  }
  assert.equal(
    await page.evaluate(
      "document.fonts.ready.then(()=>[...document.fonts].filter(f=>f.status==='loaded').length)",
    ),
    1,
  );
  assert.equal(await page.locator("#engines .row").count(), 0);
  assert(await page.locator("#scan").isHidden());
  assert.equal(await page.evaluate('getComputedStyle(document.querySelector("#engineAction")).display'), "flex");
  await page.getByText("Add an engine", { exact: true }).click();
  assert(await page.locator("#serverFields").isHidden());
  for (const [name, { port }] of Object.entries(catalog)) {
    await page.selectOption("#serverChoices", name);
    assert.equal(await page.inputValue("#serverPort"), String(port ?? ""));
  }
  await page.selectOption("#serverChoices", "custom");
  await page.click("#saveServer");
  await page.getByText("Enter a port from 1 to 65535.").waitFor();
  await page.selectOption("#serverChoices", "lmstudio");
  await page.click("#saveServer");
  await page.getByText("LM Studio / Models available").waitFor();
  await page.click("#servers summary");
  await page.selectOption("#serverChoices", "ollama");
  await page.click("#saveServer");
  await page.getByRole("button", { name: "Start Ollama" }).click();
  await page.getByText("Ollama / Models available").waitFor();
  assert(running);
  assert.equal(await page.getByRole("checkbox").count(), 0);
  await page.click("#servers summary");
  await page.selectOption("#serverChoices", "llama");
  await page.fill("#serverPort", "11434");
  await page.click("#saveServer");
  await page.getByText("Another engine already uses this port.").waitFor();
  await page.fill("#serverPort", "8081");
  await page.fill("#serverKey", "synthetic");
  await page.click("#saveServer");
  await page.getByText("llama.cpp / Check the local API key").waitFor();
  assert.equal(await page.inputValue("#serverKey"), "");
  await page.getByRole("button",{name:"Edit llama.cpp",exact:true}).click({timeout:2500});
  assert.equal(await page.inputValue("#serverPort"),"8081");
  assert.equal(await page.inputValue("#serverChoices"),"llama");
  await page.fill("#serverPort", "8082");
  await page.click("#saveServer");
  await page.getByText("llama.cpp / Models available").waitFor();
  await page.click("#servers summary");
  await page.click("#addInstance");
  await page.fill("#instanceId", "second");
  await page.click("#scan");
  await page.waitForSelector("#scan:enabled");
  assert.equal(await page.inputValue("#instanceId"), "second");
  await page.fill("#serverPort", "8083");
  await page.click("#saveServer");
  await page.getByText("llama.cpp / second / Models available").waitFor();
  const trash = page.getByRole("button",{name:"Delete llama.cpp / second",exact:true});
  await page.setViewportSize({width:345,height:740});
  assert(await page.evaluate<boolean>("document.documentElement.scrollWidth<=innerWidth"));
  await trash.click();
  assert.match(await page.innerText("#deleteEngineDialog"),/8083/);
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#engines .row").count(),4);
  await trash.click();
  await page.click("#confirmDeleteEngine");
  await page.setViewportSize({width:1040,height:900});
  await trash.waitFor({state:"detached"});
  assert(await page.getByRole("button",{name:"Edit llama.cpp",exact:true}).isVisible());
  await page.click("#servers summary");
  await page.selectOption("#serverChoices", "llama");
  await page.click("#removeServer");
  await page.click("#confirmDeleteEngine");
  await page.waitForSelector("#servers:not([open])");
  assert.equal(await page.locator("#engines .row").count(), 2);
  assert.equal(await page.locator("#engines li").count(), 2);
  const [connection, engines, startup] = await Promise.all(
    ["#connection", "#local", "#startupSettings"].map((selector) =>
      page.locator(selector).boundingBox(),
    ),
  );
  assert(connection && engines && startup);
  assert(
    connection.y + connection.height <= engines.y &&
      engines.y + engines.height <= startup.y,
    "Connection, engines and startup must flow down the page",
  );
  assert.equal(
    await page.evaluate(
      "getComputedStyle(document.querySelector('#startup'), '::before').content",
    ),
    '""',
  );
  await page.click("#startup");
  await page.waitForSelector('#startup[aria-pressed="true"]');
  assert(login);
  await page.click("#startup");
  await page.waitForSelector('#startup[aria-pressed="false"]');
  assert(!login);
  assert(await page.locator("#pair").isVisible());
  assert(await page.locator("#pairBrowser").isVisible());
  await page.click("#pairBrowser");
  await page.waitForSelector("#code:not(:empty)");
  const code = await page.innerText("#code strong");
  await page.evaluate(() => {
    let text = "";
    Object.defineProperty(navigator, "clipboard", {value: {
      writeText: async (value: string) => { text = value; },
      readText: async () => text,
    }});
  });
  await page.getByRole("button", { name: "Copy pairing code" }).click();
  await page.getByText("Copied", { exact: true }).waitFor();
  assert.equal(await page.evaluate("navigator.clipboard.readText()"), code);
  assert.equal(openedCode, code);
  assert.match(code, /^[A-F0-9]{12}$/);
  const accent = "#5151ff";
  const res = await fetch(g.url + "/claim", {
    method: "POST",
    headers: key.headers("fixture", "/claim", JSON.stringify({ code, accent })),
    body: JSON.stringify({ code, accent }),
  });
  assert.equal(res.status, 200);
  await page.waitForSelector("#swatches span");
  assert.equal(await page.locator("#swatches span").count(),4);
  assert(await page.locator("#approve").isHidden());
  assert(await page.locator("#revoke").isHidden());
  const {id,publicKey} = await res.json() as {id:string;publicKey:string};
  const body = JSON.stringify({id,publicKey});
  assert.equal((await fetch(g.url + "/confirm",{method:"POST",body,headers:key.headers("fixture","/confirm",body)})).status,200);
  await page.waitForSelector("#approve");
  assert(await page.locator("#revoke").isHidden());
  assert.equal(await page.getByRole("checkbox").count(), 0);
  assert.match(
    await page.innerText("#studioName"),
    /^Computer: Studio [A-F0-9]{8}$/,
  );
  const theme = () => page.evaluate('getComputedStyle(document.documentElement).getPropertyValue("--brand").trim()');
  const original = await theme();
  assert.notEqual(original, accent);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const checkTransition = await observeAccent(page,original,accent);
  await page.click("#approve");
  await page.waitForSelector("#accountToggle");
  assert(await page.isHidden("#revoke"));
  assert.equal(await page.locator("#models input:checked").count(), 0);
  assert(await page.isVisible("#shareStep"));
  assert(await page.evaluate("document.activeElement.id === 'shareStep'"));
  await checkTransition();
  await page.waitForSelector('html[style*="' + accent + '"]');
  assert.equal(await theme(), accent);
  assert.equal(await page.evaluate('getComputedStyle(document.querySelector("#mark path:last-child")).fill'), "rgb(81, 81, 255)");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.click("#accountToggle");
  await page.waitForSelector("#revoke");
  await page.fill("#nickname", "Writing PC");
  await page.press("#nickname", "Enter");
  await page.locator("#computer").getByText("Writing PC").waitFor();
  assert(await page.isDisabled("#start"));
  const choice = page.getByRole("checkbox").nth(1);
  assert.equal(
    await page.evaluate(
      "getComputedStyle(document.querySelector('#models input')).appearance",
    ),
    "none",
  );
  await choice.focus();
  await page.keyboard.press("Space");
  assert(await choice.isChecked());
  await choice.locator("..").click();
  assert(!(await choice.isChecked()));
  await choice.check();
  assert.equal(await page.textContent("#hint"), "1 selected. Ready to share.");
  assert.equal(await page.evaluate("getComputedStyle(document.querySelector('#shareBar')).position"), "sticky");
  await page.click("#scan");
  await page.waitForSelector("#start:enabled");
  assert(await page.isHidden("#limit"));
  await page.click("#advanced summary");
  await page
    .getByRole("button", { name: "Increase Maximum output tokens" })
    .click();
  assert.equal(await page.inputValue("#limit"), String(defaultOutput + 1));
  await page
    .getByRole("button", { name: "Decrease Maximum output tokens" })
    .click();
  assert.equal(await page.inputValue("#limit"), String(defaultOutput));
  await page.fill("#limit", "0");
  assert(await page.isDisabled("#start"));
  await page.fill("#limit", "32768");
  await page.fill("#seconds", "600");
  await page.fill("#parallel", "2");
  await page.fill("#requestKiB", "2048");
  let releaseShare!:()=>void;
  const firstClick = new Promise<void>(resolve => {releaseShare=resolve});
  let clicks=0;
  await page.route(app.url.split("#")[0],async route=>{
    if(route.request().method()==="POST" && route.request().postDataJSON()?.op==="start"){
      clicks++;
      await firstClick;
    }
    await route.continue();
  });
  await page.click("#start");
  assert.equal(await page.textContent("#start"),"Starting sharing...");
  assert(await page.isDisabled("#start"));
  releaseShare();
  await page.getByText("Online", { exact: true }).waitFor();
  assert.equal(clicks,1);
  assert(await page.getByRole("button",{name:"Delete Ollama",exact:true}).isDisabled());
  assert(await page.isDisabled("#start"));
  assert.equal(await page.textContent("#start"),"Sharing 1 model");
  await page.unroute(app.url.split("#")[0]);
  const activityUrl=app.url.split("#")[0];
  await page.route(activityUrl,async route=>{
    if(route.request().method()!=="POST")return route.continue();
    const response=await route.fetch();
    const json=await response.json();
    json.recent=[{time:"18:10",result:"Engine failed",ms:1100,engine:"ollama",detail:"Text returned HTTP 404 at /v1/completions. Check the port, model and completion mode in Cue. Local port 57777."}];
    await route.fulfill({response,json});
  });
  await page.locator("#recent .engine-detail").filter({hasText:"HTTP 404"}).waitFor({timeout:5000});
  await page.unroute(activityUrl);
  for (const name of ["Edit Ollama", "Delete Ollama"])
    assert(await page.getByRole("button", { name, exact: true }).isDisabled());
  const mode = page.locator(".model-row").filter({has:page.locator("input:checked")});
  await mode.getByRole("button",{name:"Text"}).click();
  assert(await choice.isChecked());
  assert.equal(await page.textContent("#start"),"Apply changes");
  await page.click("#start");
  await page.waitForSelector("#start:disabled");
  await page.getByText("Online", {exact:true}).waitFor();
  await page.reload();
  await mode.getByRole("button",{name:"Text",pressed:true}).waitFor();
  const formats = page.locator(".model-row button");
  assert(await formats.evaluateAll(buttons => buttons.every(button => {
    const range = button.ownerDocument.createRange();
    range.selectNodeContents(button);
    return range.getClientRects().length === 1 && button.scrollWidth <= button.clientWidth;
  })));
  await mode.getByRole("button",{name:"Chat"}).click();
  await page.click("#advanced summary");
  await page.fill("#limit","32767");
  assert.equal(await page.textContent("#start"),"Apply changes");
  await page.click("#start");
  await page.getByText(/Changes applied.*32767/).waitFor();
  await page.fill("#limit","32768");
  await page.click("#start");
  await page.getByText(/Changes applied.*32768/).waitFor();
  await page.getByText(/Generation timeout .*300 .relay limit/).waitFor();
  await page.getByText(/System tray unavailable/).waitFor();
  await page.reload();
  await page.getByText("Online", { exact: true }).waitFor();
  assert.equal(await page.locator("#limit").inputValue(), "32768");
  assert.equal(await page.locator("#seconds").inputValue(), "600");
  assert.equal(await page.locator("#parallel").inputValue(), "2");
  assert(await page.getByRole("checkbox").nth(1).isChecked());
  await page.setViewportSize({ width: 345, height: 740 });
  assert(
    await page.evaluate<boolean>(
      "document.documentElement.scrollWidth<=innerWidth",
    ),
  );
  await page.click("#accountToggle");
  await page.click("#keys summary");
  await page.click("#rotate");
  await page.getByRole("dialog").waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await page.innerText("#api"), "");
  await page.click("#rotate");
  await page.click("#confirmKey");
  await page.waitForSelector("#api:not(:empty)");
  await page.click("#disableKey");
  await page.waitForSelector("#disableKey", { state: "hidden" });
  await mode.getByRole("button",{name:"Text"}).click();
  await page.click("#start");
  await page.getByText("Online",{exact:true}).waitFor();
  await page.locator("#resetCue").scrollIntoViewIfNeeded();
  await page.evaluate(`window.scrollTo(0, document.body.scrollHeight);
    window.edits=0;
    window.tracker=new MutationObserver(changes=>window.edits+=changes.length);
    window.tracker.observe(document.querySelector("#startupSettings"), {childList:true,subtree:true})`);
  await page.waitForResponse(r => r.request().postDataJSON()?.op === "status");
  await page.waitForTimeout(100);
  assert.equal(await page.evaluate("tracker.disconnect();window.edits"), 0);
  assert(await page.evaluate("document.querySelector('#resetCue').getBoundingClientRect().bottom <= innerHeight+1"));
  await page.click("#engineStartup");
  await page.waitForSelector('#engineStartup[aria-pressed="true"]');
  await page.click("#pause");
  await page.getByText("Paused", { exact: true }).waitFor();
  app.close();
  running = false;
  app = await launch();
  await page.goto(app.url);
  await page.click("#accountToggle");
  await page.getByText("Paused", { exact: true }).waitFor();
  await page.getByText("Ollama / Models available").waitFor();
  assert(running);
  running=false;
  await page.click("#scan");
  await page.waitForSelector("#models input:checked",{state:"detached"});
  running=true;
  await page.click("#scan");
  await mode.getByRole("button",{name:"Text",pressed:true}).waitFor({timeout:3000});
  assert.equal(await page.inputValue("#nickname"), "Writing PC");
  await page.fill("#nickname", "");
  await page.click("#rename");
  await page
    .locator("#computer")
    .getByText(/^Studio [A-F0-9]{8}$/)
    .waitFor();
  assert(await page.getByRole("checkbox").nth(1).isChecked());
  assert(!(await page.getByRole("checkbox").first().isChecked()));
  assert.equal(await page.locator("#limit").inputValue(), "32768");
  assert.equal(await page.locator("#seconds").inputValue(), "600");
  assert.equal(await page.locator("#parallel").inputValue(), "2");
  assert(await page.locator("#pause").isHidden());
  assert.equal(readdirSync(preferencesDir).length, 1);
  const file = join(preferencesDir, readdirSync(preferencesDir)[0]);
  const good = readFileSync(file);
  app.close();
  running = false;
  writeFileSync(
    file,
    JSON.stringify({
      version: 1,
      models: ["ollama/test-chat"],
      engineStartup: true,
      limit: 42,
      limits: defaults,
    }),
  );
  app = await launch();
  await page.goto(app.url);
  await page.getByRole("button", { name: "Start Ollama" }).waitFor();
  assert.equal(
    await page.locator("#limit").inputValue(),
    String(defaultOutput),
  );
  assert(!running);
  assert(!good.toString().includes("test-chat"));
  assert.match(
    await page.innerText("#preferences"),
    /select your models again/i,
  );
  assert.equal(await theme(), accent);
  await page.click("#accountToggle");
  await page.click("#revoke");
  await page.waitForSelector("#pair");
  assert.equal(await theme(), original);
  assert.equal(readdirSync(preferencesDir).length, 0);
  assert.equal(await page.getByRole("checkbox").count(), 0);
  assert.equal(await page.locator("#models input:checked").count(), 0);
  await page.click("#pair");
  await page.waitForSelector("#code:not(:empty)");
  assert.equal(openedCode, code);
  await page.click("#startup");
  await page.waitForSelector('#startup[aria-pressed="true"]');
  assert(login && savedProfiles);
  await page.click("#resetCue");
  await page.keyboard.press("Escape");
  assert(engine.local.list().length);
  await page.click("#resetCue");
  await page.click("#erase");
  await page.waitForSelector("#code:empty",{state:"attached"});
  await page.waitForSelector("#pair");
  assert.deepEqual(engine.local.list(),[]);
  assert.equal(savedProfiles,null);
  assert.equal(login,false);
  assert.equal(value,null);
  await page.click("#quit");
  await page.getByText(`${brand.name} stopped.`).waitFor();
  assert.deepEqual(errors, []);
  console.log("Browser pass");
} finally {
  app.close();
  g.stop();
  rmSync(preferencesDir, { recursive: true, force: true });
  await browser.close();
}
