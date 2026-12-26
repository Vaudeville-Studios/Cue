import { brand } from "../src/shared/brand";
import { expect, test } from "bun:test";
import { loginSetting } from "../src/desktop/startup";

test("sign-in is opt-in, verifies writes and leaves a different install alone", () => {
  const path = "C:\\Program Files\\Cue\\launcher.exe";
  let row = "";
  const writes: string[][] = [];
  const login = loginSetting(path, (args) => {
    if (args[0] === "query") return row;
    writes.push(args);
    if (args[0] === "add")
      row = `    ${brand.login}    REG_SZ    ` + args[args.indexOf("/d") + 1];
    if (args[0] === "delete") row = "";
    return "";
  });
  expect(login.read()).toBe(false);
  expect(writes).toHaveLength(0);
  login.set(true);
  expect(row).toEndWith('"' + path + '"');
  expect(login.read()).toBe(true);
  login.set(true);
  expect(writes).toHaveLength(1);
  login.set(false);
  expect(login.read()).toBe(false);
  row = `    ${brand.login}    REG_SZ    "D:\\Other\\launcher.exe"`;
  expect(() => login.set(false)).toThrow();
  expect(() => login.set(true)).toThrow();
  expect(writes).toHaveLength(2);
  expect(() => loginSetting(path, () => "").set(true)).toThrow();
});
