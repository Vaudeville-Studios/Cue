// One active prompt. Never queue input across approval, key or command boundaries.
export function terminalInput(
  maxBytes: number,
  write: (text: string) => void,
  stop: () => void,
) {
  let pending: ((value: string | null) => void) | undefined;
  let hidden = false,
    closed = false,
    line = "",
    escaped = "",
    pasting = false,
    invalid = false;
  function finish(value: string | null) {
    const resolve = pending;
    pending = undefined;
    line = escaped = "";
    invalid = pasting = false;
    resolve?.(value);
  }
  function close() {
    if (closed) return;
    closed = true;
    finish(null);
    stop();
  }
  function read(prompt: string, mask = false) {
    if (closed) return Promise.resolve(null);
    if (pending) throw Error("Already reading");
    hidden = mask;
    return new Promise<string | null>((resolve) => {
      pending = resolve;
      write(prompt);
    });
  }
  function feed(chunk: string) {
    if (/[\x03\x04]/.test(chunk)) return close();
    if (!pending) return;
    const input = chunk.replace(/\r\n/g, "\n");
    // Plain pasted commands with trailing input are discarded as a unit.
    if (
      !pasting &&
      /[\r\n][\s\S]/.test(input) &&
      !input.includes("\x1b[200~")
    ) {
      write("\nMultiple lines discarded.\n");
      return finish("");
    }
    for (const char of input) {
      if (escaped || char === "\x1b") {
        escaped += char;
        if (escaped === "\x1b[200~") {
          pasting = true;
          escaped = "";
        } else if (escaped === "\x1b[201~") {
          pasting = false;
          escaped = "";
        } else if (
          !["\x1b[200~", "\x1b[201~"].some((code) => code.startsWith(escaped))
        ) {
          invalid = true;
          escaped = "";
        }
        continue;
      }
      if (char === "\r" || char === "\n") {
        if (pasting) {
          invalid = true;
          continue;
        }
        write(invalid ? "\nInvalid input discarded.\n" : "\n");
        return finish(invalid ? "" : line);
      }
      if (invalid) continue;
      if (!pasting && (char === "\x7f" || char === "\b")) {
        if (line && !hidden) write("\b \b");
        line = line.slice(0, -1);
      } else if (char < " " || char > "~" || line.length >= maxBytes)
        invalid = true;
      else {
        line += char;
        if (!hidden) write(char);
      }
    }
  }
  return { read, feed, close };
}
