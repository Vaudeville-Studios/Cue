import { test, expect } from "bun:test";
import { enginePrograms } from "../src/desktop/engine-launch";
import { origin } from "../src/shared/protocol";
test("native launchers use fixed host-specific paths", () => {
  expect(enginePrograms("darwin", "/Users/test")).toEqual({
    lmstudio: "/Users/test/.lmstudio/bin/lms",
    ollama: "/Applications/Ollama.app/Contents/Resources/ollama",
  });
  expect(enginePrograms("linux", "/home/test")).toEqual({
    lmstudio: "/home/test/.lmstudio/bin/lms",
    ollama: "/usr/local/bin/ollama",
  });
  expect(enginePrograms("win32", "C:\\test", "D:\\Local").ollama).toBe(
    "D:\\Local\\Programs\\Ollama\\ollama.exe",
  );
  expect(
    enginePrograms("win32", "C:\\test", "relative").ollama,
  ).toBeUndefined();
  expect(enginePrograms("freebsd", "/home/test")).toEqual({});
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
