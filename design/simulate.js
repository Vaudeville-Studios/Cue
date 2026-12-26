const $ = (id) => document.getElementById(id);
const previewStorage = { getItem: () => null, removeItem() {}, setItem() {} };
const [page = 0, brand = defaultMark] = location.hash
  .slice(1)
  .split("-")
  .map(Number);
function go(index, logo = selected) {
  location.hash = index + "-" + logo;
  location.reload();
}
const name = pages[page] || pages[0];
const selected = Object.hasOwn(marks, brand) ? brand : defaultMark;
$("mark").innerHTML = marks[selected];
$("caption").textContent =
  String(page + 1).padStart(2, "0") +
  " / " +
  name +
  "   +   " +
  document.querySelector('[data-mark="' + selected + '"] strong').textContent;
for (const b of document.querySelectorAll("[data-page]")) {
  b.onclick = () => go(+b.dataset.page);
  b.setAttribute("aria-current", String(+b.dataset.page === page));
  if (+b.dataset.page === page)
    b.scrollIntoView({ block: "nearest", inline: "nearest" });
}
for (const b of document.querySelectorAll("[data-mark]")) {
  b.onclick = () => go(16, +b.dataset.mark);
  b.setAttribute("aria-current", String(+b.dataset.mark === selected));
}
$("prev").onclick = () => go((page + pages.length - 1) % pages.length);
$("nextPage").onclick = () => go((page + 1) % pages.length);
$("reset").onclick = () => go(0, defaultMark);
$("return").onclick = () => go(3);
const main = document.querySelector("main"),
  other = $("other");
main.hidden = page >= 13;
$("brand").hidden = page !== 16;
other.hidden = page < 13 || page === 16;
const paired = ![0, 1, 9].includes(page);
const live = [3, 4, 6, 10, 11, 12, 13, 14].includes(page);
const models = ["ollama/Aria-8B", "lmstudio/Sonnet-12B"];
const identity = { account: "studio-demo", platform: "RoleCall" };
const data = {
  name: "STUDIO-PC",
  url: page === 9 ? "" : "https://cue.example.org",
  startup: false,
  trayAvailable: true,
  browserPairing: true,
  preferenceWarning: "",
  unconfirmed: page === 8,
  state:
    page === 4
      ? "Generating"
      : page === 6
        ? "Offline / retrying"
        : live
          ? "Online"
          : "Paused",
  launcherMs,
  engines: ["ollama", "lmstudio"].map((name) => ({
    name,
    port: previewCatalog[name].port,
    state: page === 7 ? "offline" : "ready",
    canStart: page === 7,
  })),
  models: page === 7 ? [] : models,
  shared: live ? [models[0]] : [],
  remembered: live || page === 5 ? [models[0]] : [],
  engineStartup: live || page === 5 ? false : undefined,
  limit: 4096,
  limits: { ...defaults },
  relayLimits: live ? defaults : undefined,
  recent: live
    ? [
        { time: "18:24", result: "Completed", ms: 12360 },
        { time: "18:21", result: "Cancelled", ms: 2014 },
      ]
    : [],
  ...(paired ? identity : {}),
};
const code = "C0DE1234ABCD";
let claimed = page === 1;
function platform() {
  other.hidden = false;
  other.innerHTML =
    '<small>RoleCall / Simulated account view</small><h2>Local Models</h2><p>Confirm account studio-demo in %%name%%.</p><input aria-label="%%name%% pairing code" value="' +
    code +
    '"><button class="primary">Pair with %%name%%</button><p role="status"></p>';
  other.querySelector("button").onclick = () => {
    if (other.querySelector("input").value !== code) {
      other.querySelector("[role=status]").textContent =
        "Check the pairing code.";
      return;
    }
    claimed = true;
    other.hidden = true;
    $("scan").click();
  };
  window.scrollTo(0, 0);
}
window.fetch = async (_, options) => {
  const a = JSON.parse(options.body);
  switch (a.op) {
    case "pairBrowser":
    case "pair":
      if (page !== 1) {
        claimed = false;
        platform();
      }
      return Response.json({ ...identity, code, minutes: 5, opened: true });
    case "pending":
      return Response.json({
        ...identity,
        confirmed: claimed, comparison:"ABCD 1234 ABCD 4321", account: claimed ? identity.account : null,
      });
    case "approve":
      Object.assign(data, identity);
      break;
    case "rename":
      data.nickname = a.nickname ?? undefined;
      break;
    case "pause":
      data.shared = [];
      data.state = "Paused";
      data.relayLimits = undefined;
      break;
    case "cancel":
      data.state = "Online";
      data.recent.unshift({ time: "18:25", result: "Cancelled", ms: 1207 });
      break;
    case "revoke":
      go(0);
      break;
    case "start":
      Object.assign(data, {
        state: "Online",
        limit: a.limit,
        limits: a.limits,
        shared: a.models,
        remembered: a.models,
        relayLimits: defaults,
        engineStartup: false,
      });
      break;
    case "configure":
    case "remove": {
      const name = a.profile?.engine ?? a.engine;
      data.engines = data.engines.filter((e) => e.name !== name);
      data.models = data.models.filter((m) => !m.startsWith(name + "/"));
      if (a.profile)
        data.engines.push({
          name,
          port: a.profile.port,
          state: "offline",
          canStart: false,
        });
      break;
    }
    case "launch":
      data.engines.find((e) => e.name === a.engine).state = "ready";
      data.engines.find((e) => e.name === a.engine).canStart = false;
      data.models = models.filter((x) => x.startsWith(a.engine + "/"));
      break;
    case "startup":
    case "engineStartup":
      data[a.op] = a.enabled;
      break;
    case "disableKey":
      data.appEnabled = false;
      break;
    case "rotate":
      data.appEnabled = true;
      return Response.json({ api: "DEMO ONLY / No credential created" });
    case "quit":
      go(0);
      return new Response(null, { status: 400 });
  }
  return Response.json(data);
};
if (page === 13) {
  other.innerHTML =
    "<small>Windows / Tray menu simulation</small><h2>STUDIO-PC</h2>";
  [
    "Open %%name%%",
    "Pause sharing",
    "Cancel generation",
    "Quit %%name%%",
  ].forEach((title, i) => {
    const b = document.createElement("button");
    b.textContent = title;
    b.onclick = () => go([3, 5, 3, 0][i]);
    other.append(b);
  });
}
if (page === 14) {
  other.innerHTML =
    '<small>RoleCall / Simulated model selection</small><h2>Local Models</h2><p>RoleCall assembles and stores chats. The relay carries prompts and replies to your computer.</p><p>Confirm account studio-demo in %%name%%.</p><div class="row"><input placeholder="Desktop pairing code"><button disabled>Pair with %%name%%</button><button id="refresh">Refresh</button></div><p>STUDIO-PC / Online</p><button id="select">STUDIO-PC / ollama/Aria-8B / 4096 output tokens</button><button id="remove">Revoke</button>';
  $("select").onclick = () => {
    $("select").textContent = "Selected / STUDIO-PC / ollama/Aria-8B";
    $("select").className = "primary";
  };
  $("remove").onclick = () => go(0);
  $("refresh").onclick = () => go(14);
}
if (page === 15) {
  other.innerHTML =
    "<small>Architecture / No live traffic</small><h2>" +
    relayGlyph +
    "A turn through %%name%%</h2>";
  for (const [title, detail] of [
    [
      "01 / Phone or browser",
      "Pick the computer and model in RoleCall. No mobile companion is required.",
    ],
    [
      "02 / RoleCall",
      "Account and model selection, prompt assembly, signed request and cancellation. Chats remain on RoleCall.",
    ],
    [
      "03 / Relay",
      "Account binding, model inventory, quotas and stream forwarding. The current relay can see the text.",
    ],
    [
      "04 / %%name%% Desktop",
      "Outbound connection, local permission checks, saved choices, secret vault and job controls.",
    ],
    [
      "05 / Local engine",
      "Ollama or LM Studio receives the request on loopback. Text returns over the same connection.",
    ],
  ]) {
    const a = document.createElement("article");
    a.innerHTML = "<b>" + title + "</b><p>" + detail + "</p>";
    other.append(a);
  }
}
window.addEventListener("load", () =>
  setTimeout(() => {
    if (page === 1) $("pair").click();
    if (page === 10) {
      $("advanced").open = true;
      $("advanced").scrollIntoView();
    }
    if (page === 11) {
      $("keys").open = true;
      $("keys").scrollIntoView();
    }
    if (page === 12) $("startup").scrollIntoView();
  }, 100),
);
