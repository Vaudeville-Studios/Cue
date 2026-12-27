import { test, expect } from "bun:test";
import { action } from "../src/desktop/controls";
import { origin } from "../src/shared/protocol";
test("control requests cannot launch an engine or schedule one", () => {
  expect(action.safeParse({op:"launch",engine:"ollama"}).success).toBe(false);
  expect(action.safeParse({op:"engineStartup",enabled:true}).success).toBe(false);
});
test("packaged builds reject literal addresses, local names and URL overrides", () => {
  for (const host of [
    "localhost",
    "127.0.0.1",
    "[::1]",
    "example.local",
    "cue.internal",
    "app.localhost",
    "127.1",
    "10.0.0.1",
    "cue.example.org/path",
    "user@cue.example.org",
  ])
    expect(() => origin("https://" + host)).toThrow();
  expect(origin("https://cue.example.org")).toBe("https://cue.example.org");
  expect(origin("http://127.0.0.1:1234", true)).toBe("http://127.0.0.1:1234");
});
