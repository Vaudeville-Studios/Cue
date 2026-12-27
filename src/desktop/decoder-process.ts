import { workerProfile } from "./worker-profile";
import { dirname } from "node:path";
import { reply, type StartDecoder } from "./decoder";
import { maxPacket, packets } from "./decoder-wire";

export function isolatedDecoder(script: string): StartDecoder {
  return async (raw, signal) => {
    signal.throwIfAborted();
    const profile = workerProfile();
    const spawn = () =>
      Bun.spawn({
        cmd: [script, ...(profile ? [profile.id] : []), raw ? "text" : "chat"],
        cwd: dirname(script),
        env:
          process.platform === "win32"
            ? {
                SystemRoot: process.env.SystemRoot,
                LOCALAPPDATA: process.env.LOCALAPPDATA,
              }
            : {},
        stdin: "pipe",
        stdout: "pipe",
        stderr: "ignore",
        windowsHide: true,
      });
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn();
    } catch (err) {
      await profile?.dispose();
      throw err;
    }
    const exited = child.exited.then(() => profile?.dispose());
    let budget = 16;
    const responses = packets(child.stdout, () => budget);
    let closed = false;
    function close() {
      if (closed) return;
      closed = true;
      signal.removeEventListener("abort", close);
      child.kill("SIGKILL");
      void Promise.resolve(child.stdin.end()).catch(() => {});
      void responses.return(undefined).catch(() => {});
    }
    signal.addEventListener("abort", close, { once: true });
    const startup = setTimeout(close, 5000);
    try {
      if ((await responses.next()).value !== "ready" || closed) throw Error();
    } catch {
      close();
      await exited;
      throw Error("Reply decoder unavailable");
    } finally {
      clearTimeout(startup);
    }
    return {
      async close() {
        close();
        await exited;
      },
      async decode(lines) {
        const timer = setTimeout(close, 5000);
        try {
          if (closed) throw Error();
          const packet = JSON.stringify(lines) + "\n";
          if (Buffer.byteLength(packet) > maxPacket) throw Error();
          budget = Math.min(maxPacket, Buffer.byteLength(packet) + 256);
          child.stdin.write(packet);
          await child.stdin.flush();
          const result = reply.parse((await responses.next()).value);
          if (
            closed ||
            ("text" in result &&
              Buffer.byteLength(result.text) > Buffer.byteLength(packet))
          )
            throw Error();
          return result;
        } catch {
          close();
          throw Error("Reply decoder stopped");
        } finally {
          clearTimeout(timer);
        }
      },
    };
  };
}
