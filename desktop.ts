import { hostname } from "node:os";
import { z } from "zod";
import { adapters } from "./engine";
import { connect, type Pair } from "./connection";
import { identity, model, origin, secret, key } from "./protocol";
import html from "./ui.html" with { type: "text" };
const saved = identity.extend({ token: key });
const action = z.discriminatedUnion("op", [
  z.strictObject({
    op: z.enum([
      "scan",
      "pair",
      "pending",
      "pause",
      "cancel",
      "revoke",
      "status",
      "quit",
      "rotate",
    ]),
  }),
  z.strictObject({ op: z.literal("approve"), ...identity.shape }),
  z.strictObject({
    op: z.literal("start"),
    models: z.array(model).min(1).max(64),
    limit: z.int().min(1).max(8192),
  }),
]);
type Vault = {
  load: () => Promise<string | null>;
  store: (value: string | null) => Promise<void>;
};
export async function desktop(
  url: string,
  vault: Vault,
  engine = adapters(),
  port = 0,
) {
  const admin = secret(),
    name = hostname();
  const previous = url ? await vault.load() : null;
  let pair: Pair | undefined = previous
    ? saved.parse(JSON.parse(previous))
    : undefined;
  let pending = "",
    state = "Paused",
    models: string[] = [],
    shared: string[] = [],
    limit = 1024;
  let connection: ReturnType<typeof connect> | undefined,
    busy = false;
  const recent: string[] = [];
  function pause() {
    connection?.close();
    connection = undefined;
    shared = [];
    state = "Paused";
  }
  async function api(path: string, token: string, body?: object) {
    const res = await fetch(url + path, {
      method: body ? "POST" : path === "/device" ? "DELETE" : "GET",
      headers: {
        Authorization: "Bearer " + token,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw Error();
    return res.json();
  }
  let touched = Date.now();
  const watchdog = setInterval(() => {
    if (Date.now() - touched > 90000) close();
  }, 5000);
  function close() {
    clearInterval(watchdog);
    pause();
    server.stop(true);
  }
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port,
    maxRequestBodySize: 32768,
    async fetch(req) {
      if (req.headers.get("host") !== server.url.host)
        return new Response(null, { status: 403 });
      if (req.method === "GET" && req.url === server.url.href)
        return new Response(html, {
          headers: {
            "content-type": "text/html;charset=utf-8",
            "content-security-policy":
              "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
            "cache-control": "no-store",
          },
        });
      if (
        req.method !== "POST" ||
        req.headers.get("origin") !== server.url.origin ||
        req.headers.get("authorization") !== "Bearer " + admin
      )
        return new Response(null, { status: 403 });
      touched = Date.now();
      if (req.headers.get("x-stop") === "pause") {
        pause();
        return Response.json({ ok: true });
      }
      if (req.headers.get("x-stop") === "cancel") {
        connection?.cancel();
        return Response.json({ ok: true });
      }
      if (busy) return new Response(null, { status: 409 });
      busy = true;
      try {
        const a = action.parse(await req.json());
        switch (a.op) {
          case "scan":
            models = (
              await Promise.all([
                engine.discover("lmstudio"),
                engine.discover("ollama"),
              ])
            ).flat();
            break;
          case "pair":
            if (!url || pair) throw Error();
            pending = secret();
            return Response.json(await api("/pair", pending, { name }));
          case "pending":
            return Response.json(await api("/pending", pending));
          case "approve": {
            if (pair || !pending) throw Error();
            const { account, platform } = a;
            const approval = { account, platform, token: pending };
            await vault.store(JSON.stringify(approval));
            pair = approval;
            pending = "";
            z.strictObject({ id: z.uuid() }).parse(
              await api("/approve", pair.token, { account, platform }),
            );
            break;
          }
          case "rotate":
            if (!pair) throw Error();
            return Response.json(
              z
                .strictObject({ api: key })
                .parse(await api("/api-key", pair.token, {})),
            );
          case "start":
            if (!pair || !a.models.every((m) => models.includes(m)))
              throw Error();
            pause();
            shared = a.models;
            limit = a.limit;
            connection = connect(
              url,
              pair,
              shared,
              limit,
              engine,
              (s) => (state = s),
              (result, ms) => {
                recent.unshift(
                  new Date().toLocaleTimeString() +
                    "   " +
                    result +
                    " · " +
                    ms +
                    " ms",
                );
                recent.length = Math.min(recent.length, 10);
              },
            );
            break;
          case "pause":
            pause();
            break;
          case "cancel":
            connection?.cancel();
            break;
          case "revoke":
            pause();
            if (pair)
              z.strictObject({ revoked: z.literal(true) }).parse(
                await api("/device", pair.token),
              );
            await vault.store(null);
            pair = undefined;
            pending = "";
            break;
          case "quit":
            pause();
            setTimeout(close, 100);
            break;
        }
        return Response.json({
          state,
          name,
          url,
          models,
          shared,
          limit,
          account: pair?.account,
          platform: pair?.platform,
          recent,
        });
      } catch {
        return Response.json(
          {
            error:
              "Action failed. Check the gateway, code and credential store.",
          },
          { status: 400 },
        );
      } finally {
        busy = false;
      }
    },
  });
  return { url: server.url.href + "#" + admin, close };
}
declare const RELAY_ORIGIN: string | undefined;
if (import.meta.main) {
  if (process.argv.includes("--version")) {
    console.log("Cue 0.1.0-preview");
    process.exit(0);
  }
  const configured =
    typeof RELAY_ORIGIN === "string" ? RELAY_ORIGIN : process.env.BRIDGE_URL;
  const url = configured
    ? origin(configured, process.env.BRIDGE_DEV === "1")
    : "";
  const entry = { service: "Cue", name: url };
  const app = await desktop(
    url,
    {
      load: () => Bun.secrets.get(entry),
      store: async (value) => {
        if (value) await Bun.secrets.set({ ...entry, value });
        else await Bun.secrets.delete(entry);
      },
    },
    adapters(),
    37641,
  );
  Bun.spawn(["rundll32.exe", "url.dll,FileProtocolHandler", app.url]);
}
