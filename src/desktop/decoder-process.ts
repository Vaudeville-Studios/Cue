import { type deviceReply, receipts } from "./device-reply";
import { workerDigest } from "./worker-integrity";
import { sessionPolicy, type Scope } from "./session-policy";
import { candidates, operation, prompt, turns } from "./engine-data";
import { z } from "zod";
import { workerProfile } from "./worker-profile";
import { dirname } from "node:path";
import { reply, type StartDecoder } from "./decoder";
import { maxPacket, packets } from "./decoder-wire";

declare const WORKER_SHA256: string;
export function isolatedDecoder(script: string, testDigest?: string) {
  const expected =
    typeof WORKER_SHA256 === "undefined" ? testDigest : WORKER_SHA256;
  const active = new Map<() => void, Promise<void>>();
  const shutdown = new AbortController();
  async function open(
    mode: "device" | "relay" | "chat" | "text",
    signal: AbortSignal,
  ) {
    shutdown.signal.throwIfAborted();
    signal.throwIfAborted();
    if (expected !== undefined) {
      if (
        (await workerDigest(
          script,
          AbortSignal.any([signal, shutdown.signal]),
        )) !== expected
      )
        throw Error("Worker integrity check failed");
      shutdown.signal.throwIfAborted();
      signal.throwIfAborted();
    }
    const profile = workerProfile();
    const spawn = () =>
      Bun.spawn({
        cmd: [script, ...(profile ? [profile.id] : []), mode],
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
    let budget = 16,
      available = 0;
    const responses = packets(child.stdout, () => budget);
    let closed = false;
    let interrupt: (() => void) | undefined;
    function pending<T>(operation: Promise<T>) {
      return new Promise<T>((resolve, reject) => {
        interrupt = () => reject(Error("Worker closed"));
        operation.then(resolve, reject);
        if (closed) interrupt();
      }).finally(() => {
        interrupt = undefined;
      });
    }
    function close() {
      if (closed) return;
      closed = true;
      signal.removeEventListener("abort", close);
      interrupt?.();
      if (child.exitCode === null) child.kill("SIGKILL");
      void Promise.resolve(child.stdin.end()).catch(() => {});
      void responses.return(undefined).catch(() => {});
    }
    void child.exited.then(close, close);
    active.set(close, exited);
    const remove = () => active.delete(close);
    void exited.then(remove, remove);
    signal.addEventListener("abort", close, { once: true });
    const startup = setTimeout(close, 5000);
    try {
      if ((await pending(responses.next())).value !== "ready" || closed)
        throw Error();
    } catch {
      close();
      await exited;
      throw Error("Reply decoder unavailable");
    } finally {
      clearTimeout(startup);
    }
    async function exchange<T>(
      value:
        | z.infer<typeof deviceReply>
        | z.infer<typeof operation>
        | { op: "relay"; json: string }
        | { op: "bind"; scope: Scope },
      schema: z.ZodType<T>,
    ) {
      const timer = setTimeout(close, 5000);
      try {
        if (closed) throw Error();
        if (value.op === "relay" && /[\n\r]/.test(value.json)) throw Error();
        const packet =
          (value.op === "relay"
            ? value.json
            : JSON.stringify(value.op === "bind" ? value.scope : value)) + "\n";
        if (Buffer.byteLength(packet) > maxPacket) throw Error();
        budget = Math.min(
          maxPacket,
          Buffer.byteLength(packet) *
            (value.op === "prepare" || value.op === "discover" ? 2 : 1) +
            256,
        );
        if (value.op === "decode") {
          available +=
            value.data === null ? 0 : Buffer.byteLength(value.data, "base64");
          budget = Math.min(maxPacket, available * 2 + 512);
        }
        child.stdin.write(packet);
        await pending(Promise.resolve(child.stdin.flush()));
        const response = (await pending(responses.next())).value;
        if (closed) throw Error();
        if (value.op === "decode") {
          const frame = reply.parse(response);
          if (
            "text" in frame &&
            (available -= Buffer.byteLength(frame.text)) < 0
          )
            throw Error();
        }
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
      exchange,
      exited: child.exited.then(() => {}),
    };
  }
  const start: StartDecoder = async (raw, signal) => {
    const { close, exchange } = await open(raw ? "text" : "chat", signal);
    return {
      close,
      async discover(bytes) {
        return exchange(
          { op: "discover", data: Buffer.from(bytes).toString("base64") },
          candidates,
        );
      },
      async prepare(messages, stop) {
        return raw
          ? exchange({ op: "prepare", messages, stop }, prompt)
          : exchange({ op: "prepare", messages }, turns);
      },
      async decode(bytes) {
        return exchange(
          {
            op: "decode",
            data: bytes === null ? null : Buffer.from(bytes).toString("base64"),
          },
          reply,
        );
      },
    };
  };
  return Object.assign(start, {
    async device(signal: AbortSignal) {
      const { exchange, close, exited } = await open("device", signal);
      return {
        close,
        exited,
        async read(path: keyof typeof receipts, json: string) {
          const value = await exchange(
            { op: "receipt", path, json },
            z.unknown(),
          );
          if (value === null || JSON.stringify(value) !== json)
            throw Error("Invalid Cue receipt");
          return receipts[path].parse(value);
        },
      };
    },
    async relay(signal: AbortSignal) {
      const { close, exchange, exited } = await open("relay", signal);
      return {
        close,
        exited,
        async bind(grant: Scope) {
          const verify = sessionPolicy(grant);
          await exchange({ op: "bind", scope: grant }, z.literal("bound"));
          return async (json: string) => {
            const result = await exchange(
              { op: "relay", json },
              z.strictObject({
                frame: z
                  .unknown()
                  .refine((value) => JSON.stringify(value) === json),
                allowed: z.boolean(),
              }),
            );
            const decision = verify(result.frame);
            return { ...decision, allowed: decision.allowed && result.allowed };
          };
        },
      };
    },
    async shutdown() {
      shutdown.abort();
      for (const close of active.keys()) close();
      await Promise.allSettled(active.values());
    },
  });
}
