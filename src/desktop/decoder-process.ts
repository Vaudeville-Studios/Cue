import { candidates, operation, prompt, turns } from "./engine-data";
import type { z } from "zod";
import { workerProfile } from "./worker-profile";
import { dirname } from "node:path";
import { reply, type StartDecoder } from "./decoder";
import { maxPacket, packets } from "./decoder-wire";

export function isolatedDecoder(script: string) {
  const active = new Map<() => void, Promise<void>>();
  let stopped = false;
  const start: StartDecoder = async (raw, signal) => {
    if (stopped) throw Error("Worker service closed");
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
    active.set(close, exited);
    const remove = () => active.delete(close);
    void exited.then(remove, remove);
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
    async function exchange<T>(
      value: z.infer<typeof operation>,
      schema: z.ZodType<T>,
    ) {
      const timer = setTimeout(close, 5000);
      try {
        if (closed) throw Error();
        const packet = JSON.stringify(value) + "\n";
        if (Buffer.byteLength(packet) > maxPacket) throw Error();
        budget = Math.min(
          maxPacket,
          Buffer.byteLength(packet) * (value.op === "decode" ? 1 : 2) + 256,
        );
        child.stdin.write(packet);
        await child.stdin.flush();
        const response = (await responses.next()).value;
        if (closed) throw Error();
        return schema.parse(response);
      } catch {
        close();
        throw Error("Reply decoder stopped");
      } finally {
        clearTimeout(timer);
      }
    }
    return {
      async close() {
        close();
        await exited;
      },
      async discover(json) {
        return exchange({ op: "discover", json }, candidates);
      },
      async prepare(messages) {
        return raw
          ? exchange({ op: "prepare", messages }, prompt)
          : exchange({ op: "prepare", messages }, turns);
      },
      async decode(lines) {
        return exchange({ op: "decode", lines }, reply);
      },
    };
  };
  return Object.assign(start, {
    async shutdown() {
      stopped = true;
      for (const close of active.keys()) close();
      await Promise.allSettled(active.values());
    },
  });
}
