import { bytes, command, duration, type Event } from "./protocol";
import { adapters } from "./engine";
export type Pair = { account: string; platform: string; token: string };
export function connect(
  url: string,
  pair: Pair,
  models: string[],
  limit: number,
  engine: ReturnType<typeof adapters>,
  status: (state: string) => void,
  activity: (result: string, ms: number) => void,
) {
  let stopped = false,
    socket: WebSocket | undefined,
    retry = 500,
    active: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout>;
  async function retryOpen() {
    try {
      const response = await fetch(url + "/binding", {
        headers: { Authorization: "Bearer " + pair.token },
        redirect: "error",
        signal: AbortSignal.timeout(5000),
      });
      const binding = await response.json();
      if (stopped) return;
      if (
        response.ok &&
        binding &&
        typeof binding === "object" &&
        "bound" in binding &&
        binding.bound === false
      ) {
        status("Revoked. Disconnect to clear");
        return;
      }
    } catch {
      /* WebSocket retry handles an unavailable gateway. */
    }
    open();
  }
  function open() {
    if (stopped) return;
    status("Connecting");
    const ws = (socket = new WebSocket(
      url.replace(/^http/, "ws") + "/connect",
      { headers: { Authorization: "Bearer " + pair.token } },
    ));
    let session = "",
      next: (() => void) | undefined,
      current = "";
    const seen = new Set<string>();
    const hello = setTimeout(() => ws.close(), 10000);
    const send = (frame: Event) => {
      if (ws.readyState === 1 && ws.bufferedAmount < bytes)
        ws.send(JSON.stringify(frame));
      else ws.close();
    };
    ws.onclose = () => {
      clearTimeout(hello);
      active?.abort();
      if (!stopped) {
        status("Offline · retrying");
        timer = setTimeout(retryOpen, retry + Math.random() * 300);
        retry = Math.min(retry * 2, 30000);
      }
    };
    ws.onerror = () => ws.close();
    ws.onmessage = async ({ data }) => {
      if (stopped) return;
      try {
        if (typeof data !== "string" || Buffer.byteLength(data) > bytes + 1024)
          throw Error();
        const msg = command.parse(JSON.parse(data));
        if (msg.op === "hello") {
          if (
            session ||
            msg.account !== pair.account ||
            msg.platform !== pair.platform
          )
            throw Error();
          clearTimeout(hello);
          session = msg.session;
          retry = 500;
          send({ op: "inventory", session, models, max_tokens: limit });
          status("Online");
          return;
        }
        if (msg.session !== session) throw Error();
        if (msg.op !== "generate_text") {
          if (msg.id === current) {
            if (msg.op === "cancel") active?.abort();
            else next?.();
          }
          return;
        }
        const { id, body, deadline } = msg;
        if (seen.has(id) || seen.size >= 10000) throw Error();
        seen.add(id);
        if (
          active ||
          !models.includes(body.model) ||
          deadline <= Date.now() ||
          body.max_tokens > limit
        ) {
          send({ op: "error", session, id, code: "unavailable" });
          return;
        }
        const job = (active = new AbortController());
        current = id;
        const start = Date.now();
        const timeout = setTimeout(
          () => job.abort(),
          Math.min(duration, deadline - start),
        );
        send({ op: "ack", session, id });
        status("Generating");
        let result = "Completed";
        try {
          const end = await engine.generate(
            body,
            job.signal,
            (text) =>
              new Promise<void>((resolve, reject) => {
                job.signal.throwIfAborted();
                const cancel = () => reject(Error());
                next = () => {
                  next = undefined;
                  job.signal.removeEventListener("abort", cancel);
                  resolve();
                };
                job.signal.addEventListener("abort", cancel, { once: true });
                send({ op: "delta", id, session, text });
              }),
          );
          job.signal.throwIfAborted();
          send({ op: "done", id, session, ...end });
        } catch {
          result = job.signal.aborted ? "Cancelled" : "Engine failed";
          send({
            op: "error",
            id,
            session,
            code: job.signal.aborted ? "cancelled" : "engine_failed",
          });
        } finally {
          clearTimeout(timeout);
          current = "";
          active = undefined;
          next = undefined;
          activity(result, Date.now() - start);
          if (!stopped && ws.readyState === 1) status("Online");
        }
      } catch {
        ws.close();
      }
    };
  }
  open();
  return {
    cancel() {
      active?.abort();
    },
    close() {
      stopped = true;
      clearTimeout(timer);
      active?.abort();
      socket?.close();
    },
  };
}
