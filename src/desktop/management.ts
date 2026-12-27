import { readJson } from "../../sdk/src/response";
import { desktopVersion, managementBytes } from "../shared/protocol";
import type { localDefaults } from "./desktop-policy";

export function management(
  url: string,
  policy: typeof localDefaults,
  stop: AbortSignal,
) {
  return async function api(path: string, token: string, body?: object) {
    stop.throwIfAborted();
    const res = await fetch(url + path, {
      method: body ? "POST" : path === "/device" ? "DELETE" : "GET",
      headers: {
        "X-Cue-Version": desktopVersion,
        ...(path === "/pending" ? { "X-Cue-Accent": "hex" } : {}),
        Authorization: "Bearer " + token,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.any([
        stop,
        AbortSignal.timeout(
          path === "/binding" ? policy.bindingMs : policy.managementMs,
        ),
      ]),
    });
    return readJson(res, managementBytes);
  };
}
