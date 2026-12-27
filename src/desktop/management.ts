import { fifo } from "./fifo";
import { request as http } from "node:http";
import { request as https } from "node:https";
import { Readable } from "node:stream";
import type { isolatedDecoder } from "./decoder-process";
import { CueError, read } from "../../sdk/src/response";
import {
  deviceRequests,
  origin,
  key,
  desktopVersion,
  managementBytes,
} from "../shared/protocol";
import type { localDefaults } from "./desktop-policy";

declare const RELAY_ORIGIN: string;
function relayOrigin(url: string) {
  const local = url.startsWith("http:");
  origin(url, local);
  if (typeof RELAY_ORIGIN === "undefined" ? !local : url !== RELAY_ORIGIN)
    throw Error("Unapproved Cue relay");
  return url;
}
export function relaySocket(url: string, token: string) {
  return new WebSocket(relayOrigin(url).replace(/^http/, "ws") + "/connect", {
    headers: {
      "X-Cue-Version": desktopVersion,
      Authorization: "Bearer " + key.parse(token),
    },
  });
}

function send(
  url: string,
  signal: AbortSignal,
  method: string,
  headers: Record<string, string>,
  body?: string,
) {
  const request = url.startsWith("https:") ? https : http;
  return new Promise<Response>((resolve, reject) => {
    const req = request(
      url,
      { agent: false, signal, rejectUnauthorized: true, method, headers },
      (response) => {
        const status = response.statusCode ?? 502;
        if (status !== 200) {
          response.destroy();
          if (status === 302 || status === 307)
            resolve(
              new Response(null, {
                status,
                headers: { location: response.headers.location ?? "" },
              }),
            );
          else reject(new CueError(status, "Cue request failed"));
          return;
        }
        resolve(
          new Response(Readable.toWeb(response) as ReadableStream<Uint8Array>),
        );
      },
    );
    req.once("error", reject);
    req.end(body);
  });
}
export function releaseFile(url: string, options: { signal: AbortSignal }) {
  const target = new URL(url);
  if (
    target.username ||
    target.password ||
    !(
      target.origin === "https://github.com" ||
      target.origin === "https://release-assets.githubusercontent.com"
    )
  )
    throw Error("Unapproved update destination");
  return send(target.href, options.signal, "GET", {
    "User-Agent": "Cue/" + desktopVersion,
  });
}

export function management(
  url: string,
  policy: typeof localDefaults,
  stop: AbortSignal,
  inspect: Awaited<
    ReturnType<ReturnType<typeof isolatedDecoder>["device"]>
  >["read"],
) {
  const queue = fifo();
  return async function api(path: string, token: string, body?: object) {
    stop.throwIfAborted();
    relayOrigin(url);
    key.parse(token);
    if (!Object.hasOwn(deviceRequests, path))
      throw Error("Unsupported management operation");
    const payload =
      deviceRequests[path as keyof typeof deviceRequests].parse(body);
    const signal = AbortSignal.any([
      stop,
      AbortSignal.timeout(
        path === "/binding" ? policy.bindingMs : policy.managementMs,
      ),
    ]);
    const res = await send(
      url + path,
      signal,
      payload ? "POST" : path === "/device" ? "DELETE" : "GET",
      {
        "X-Cue-Version": desktopVersion,
        ...(path === "/pending" ? { "X-Cue-Accent": "hex" } : {}),
        Authorization: "Bearer " + token,
        "content-type": "application/json",
      },
      JSON.stringify(payload),
    );
    if (!res.ok) throw new CueError(res.status, "Cue request failed");
    let json = "";
    for await (const chunk of read(res, managementBytes)) json += chunk;
    signal.throwIfAborted();
    const release = await queue.acquire(signal, 1);
    // An expired caller can leave, but the next receipt must wait for this reply.
    return new Promise<Awaited<ReturnType<typeof inspect>>>(
      (resolve, reject) => {
        const abort = () => reject(signal.reason);
        signal.addEventListener("abort", abort, { once: true });
        void Promise.resolve()
          .then(() => {
            signal.throwIfAborted();
            return inspect(path as keyof typeof deviceRequests, json);
          })
          .then(resolve, reject)
          .finally(() => {
            signal.removeEventListener("abort", abort);
            release();
          });
      },
    );
  };
}
