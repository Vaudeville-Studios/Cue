import { brand } from "./brand";
import { test, expect } from "bun:test";
import { attachShell } from "./shell";

function fixture(visible = true, menuFails = false) {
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
  );
  async function click(label: string) {
    fire("tray-clicked", { data: { action: menu.get(label) } });
    await Promise.resolve();
  }
  return { actions, fire, click, stop, menu };
}

test("closing preserves sharing, tray restores the same minimized window and only runs explicit commands", async () => {
  const { actions, fire, click, stop } = fixture();
  const event = { response: { allow: true } };
  fire("will-close", event);
  expect(event.response.allow).toBe(false);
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
  expect(actions.at(-1)).toBe("quit");
});

test("a destroyed window can reopen, but losing the tray stops the service on close", async () => {
  const shell = fixture();
  shell.fire("close");
  await shell.click(`Open ${brand.name}`);
  expect(shell.actions).toEqual(["create", "create"]);
  const fallback = fixture(false);
  fallback.fire("will-close", { response: undefined });
  fallback.fire("close");
  expect(fallback.menu.size).toBe(0);
  expect(fallback.actions).toEqual(["create", "quit"]);
});

test("a broken native tray menu cannot strand sharing in the background", () => {
  const fallback = fixture(true, true);
  fallback.fire("will-close", { response: { allow: true } });
  fallback.fire("close");
  expect(fallback.actions).toEqual(["create", "quit"]);
});
