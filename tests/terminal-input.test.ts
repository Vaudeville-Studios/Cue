import { expect, test } from "bun:test";
import { terminalInput } from "../src/cli/terminal-input";

function fixture() {
  let output = "",
    stopped = 0;
  const gate = terminalInput(
    32,
    (s) => (output += s),
    () => stopped++,
  );
  return { ...gate, output: () => output, stopped: () => stopped };
}

test("commands cannot queue while busy or cross into a secret prompt", async () => {
  const io = fixture();
  const first = io.read("> ");
  io.feed("approve\rsecret\rshare model\r");
  expect(await first).toBe("");
  expect(io.output()).not.toContain("secret");
  io.feed("stale input\r");
  const before = io.output();
  const next = io.read("key ", true);
  io.feed("discard\x7f!");
  io.feed("\r");
  expect(await next).toBe("discar!");
  expect(io.output()).toBe(before + "key \n");
});

test("bracketed paste works for one line and rejects embedded newlines across chunks", async () => {
  const io = fixture();
  const first = io.read("> ");
  io.feed("\x1b[20");
  io.feed("0~scan\x1b[201~\r");
  expect(await first).toBe("scan");
  const next = io.read("> ");
  io.feed("\x1b[200~status\r");
  io.feed("approve\r\x1b[201~\r");
  expect(await next).toBe("");
});

test("bounded input, shutdown and EOF leave no pending answers", async () => {
  for (const end of ["\x03", "\x04"]) {
    const io = fixture();
    const exact = io.read("", true);
    io.feed("a".repeat(32) + "\r");
    expect(await exact).toHaveLength(32);
    const tooLong = io.read("", true);
    io.feed("a".repeat(33) + "\r");
    expect(await tooLong).toBe("");
    const secret = io.read("", true);
    io.feed("partial" + end);
    expect(await secret).toBeNull();
    io.close();
    expect(io.stopped()).toBe(1);
    expect(await io.read("> ")).toBeNull();
  }
});
