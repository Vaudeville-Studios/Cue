import { request } from "node:http";

// Bun 1.4 fetch can forward even literal loopback URLs through HTTP_PROXY.
export type EngineResponse = {
  status: number;
  body: AsyncIterable<Uint8Array> | null;
};
export type EngineRequest = (
  url: string,
  init: RequestInit,
) => Promise<EngineResponse>;
export const direct: EngineRequest = (url, init) =>
  new Promise((resolve, reject) => {
    const target = new URL(url);
    if (target.hostname !== "127.0.0.1" || target.protocol !== "http:")
      throw Error("Local server required");
    const signal = init.signal ?? undefined;
    signal?.throwIfAborted();
    const req = request(
      target,
      {
        agent: false,
        signal,
        method: init.method,
        headers: Object.fromEntries(new Headers(init.headers)),
      },
      (res) => {
        const status = res.statusCode ?? 502;
        if (status !== 200) {
          res.destroy();
          resolve({ status, body: null });
          return;
        }
        const abort = () => res.destroy(Error("Cancelled"));
        signal?.addEventListener("abort", abort, { once: true });
        res.once("close", () => signal?.removeEventListener("abort", abort));
        resolve({ status, body: res });
        if (signal?.aborted) abort();
      },
    );
    req.once("error", reject);
    req.end(init.body);
  });
