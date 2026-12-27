import { brand } from "../src/shared/brand";
import { test, expect } from "bun:test";
import { attachShell } from "../src/desktop/shell";

function fixture(
  visible = true,
  menuFails = false,
  popup?: Parameters<typeof attachShell>[3],
) {
  const actions: string[] = [];
  const events = new Map<string, (e: unknown) => void>();
  const on = (name: string, handler: (e: unknown) => void) =>
    events.set(name, handler);
  const record = (name: string) => () => {
    actions.push(name);
  };
  const fire = (name: string, event: unknown = {}) => events.get(name)?.(event);
  const menu = new Map<string, string>();
  const stop = attachShell(
    {
      visible,
      remove() {
        this.visible = false;
        actions.push("remove");
      },
      on,
      setMenu(items) {
        if (menuFails) throw Error("Unavailable");
        for (const item of items)
          if (item.type === "normal" && item.action)
            menu.set(item.label, item.action);
      },
    },
    () => {
      actions.push("create");
      return {
        on,
        hide: record("hide"),
        show: record("show"),
        activate: record("activate"),
        isMinimized: () => true,
        unminimize: record("restore"),
      };
    },
    { close: record("quit"), pause: record("pause"), cancel: record("cancel") },
    popup,
  );
  async function click(label: string) {
    fire("tray-clicked", { data: { action: menu.get(label) } });
    await Promise.resolve();
  }
  return { actions, fire, click, stop, menu };
}

test("tray restores the same minimized window and only runs explicit commands", async () => {
  const { actions, fire, click, stop } = fixture();
  await click("Hide window");
  await click(`Open ${brand.name}`);
  expect(actions).toEqual(["create", "hide", "show", "restore", "activate"]);
  fire("tray-clicked", { data: { action: "start" } });
  await click("Cancel generation");
  await click("Pause sharing");
  await click(`Quit ${brand.name}`);
  expect(actions.slice(4)).toEqual(["activate", "cancel", "pause", "quit"]);
  stop();
  const closing = { response: { allow: true } };
  fire("will-close", closing);
  await click(`Open ${brand.name}`);
  expect(closing.response.allow).toBe(true);
  expect(actions.slice(-2)).toEqual(["quit", "remove"]);
});

test("closing the window exits even with a tray", async () => {
  const shell = fixture();
  shell.fire("close");
  await shell.click(`Open ${brand.name}`);
  expect(shell.actions).toEqual(["create", "quit"]);
  const fallback = fixture(false);
  fallback.fire("will-close", { response: undefined });
  fallback.fire("close");
  expect(fallback.menu.size).toBe(0);
  expect(fallback.actions).toEqual(["create", "quit"]);
});

test("Windows tray accepts one selection per popup and ignores stale replies", async () => {
  const menus: ReturnType<NonNullable<Parameters<typeof attachShell>[3]>>[] =
    [];
  const labels: string[][] = [];
  let disposed = 0;
  const shell = fixture(true, false, () => {
    const worker = {
      onmessage: null,
      onerror: null,
      postMessage(items: string[]) {
        labels.push(items);
      },
      terminate() {
        disposed++;
      },
    };
    menus.push(worker);
    return worker;
  });
  const click = () => shell.fire("tray-clicked", { data: { action: "" } });
  const choose = async (data: string) => {
    const menu = menus.at(-1)!;
    menu.onmessage?.call(menu as Worker, new MessageEvent("message", { data }));
    await Promise.resolve();
  };
  click();
  click();
  expect(labels).toEqual([
    [
      `Open ${brand.name}`,
      "Hide window",
      "Pause sharing",
      "Cancel generation",
      `Quit ${brand.name}`,
    ],
  ]);
  await choose("");
  await choose(`Quit ${brand.name}`);
  for (const label of ["unknown", ...labels[0]]) {
    click();
    await choose(label);
  }
  click();
  shell.fire("close");
  expect(disposed).toBe(7);
  expect(shell.actions).toEqual([
    "create",
    "show",
    "restore",
    "activate",
    "hide",
    "pause",
    "cancel",
    "quit",
  ]);
});

test("a broken native tray menu cannot strand sharing in the background", () => {
  const fallback = fixture(true, true);
  fallback.fire("will-close", { response: { allow: true } });
  fallback.fire("close");
  expect(fallback.actions).toEqual(["remove", "create", "quit"]);
});

test("shutdown disposes an open Windows popup and ignores its late action", async () => {
  let disposed = false;
  const menu: ReturnType<NonNullable<Parameters<typeof attachShell>[3]>> = {
    onmessage: null,
    onerror: null,
    postMessage() {},
    terminate() {
      disposed = true;
    },
  };
  const shell = fixture(true, false, () => menu);
  shell.fire("tray-clicked", { data: { action: "" } });
  shell.stop();
  menu.onmessage?.call(
    menu as Worker,
    new MessageEvent("message", { data: "Pause sharing" }),
  );
  await Promise.resolve();
  expect(disposed).toBe(true);
  expect(shell.actions).toEqual(["create", "remove"]);
});
