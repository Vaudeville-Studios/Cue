import { expect, test } from "bun:test";
import { adapters } from "./test-engines";
import { cueService } from "../src/desktop/service";
import { loginSetting } from "../src/desktop/startup";

test("sign-in is opt-in, verifies writes and leaves a different install alone", () => {
  const path = "C:\\Program Files\\Cue\\launcher.exe";
  let row: string | null = null;
  const writes: (string | null)[] = [];
  const login = loginSetting(path, {
    read: () => row,
    write(value) {
      writes.push(value);
      row = value;
    },
  });
  expect(login.read()).toBe(false);
  expect(writes).toHaveLength(0);
  login.set(true);
  expect(writes).toEqual(['"' + path + '"']);
  expect(login.read()).toBe(true);
  login.set(true);
  expect(writes).toHaveLength(1);
  login.set(false);
  expect(login.read()).toBe(false);
  expect(writes.at(-1)).toBeNull();
  row = '"D:\\Other\\launcher.exe"';
  expect(() => login.set(false)).toThrow();
  expect(() => login.set(true)).toThrow();
  expect(writes).toHaveLength(2);
  expect(() =>
    loginSetting(path, { read: () => null, write() {} }).set(true),
  ).toThrow();
});

test("confirmed reset clears local data when another installation owns startup", async () => {
  const engine = adapters();
  let profiles: string | null = JSON.stringify([
    { engine: "ollama", port: 11434 },
  ]);
  await engine.local.restore({
    load: async () => profiles,
    store: async (value) => {
      profiles = value;
    },
  });
  let writes = 0;
  const startup = loginSetting("C:\\Cue\\launcher.exe", {
    read: () => '"D:\\Other\\launcher.exe"',
    write() {
      writes++;
    },
  });
  const service = await cueService(
    "",
    { load: async () => null, store: async () => {} },
    engine,
    { startup },
  );
  try {
    expect(service.snapshot().startup).toBeUndefined();
    await service.execute({ op: "reset", confirm: "erase" });
    expect(profiles).toBeNull();
    expect(writes).toBe(0);
  } finally {
    service.close();
  }
});
