import { Database } from "bun:sqlite";
import { randomUUID, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { bytes, chat, event, hash, key, label, secret } from "./protocol";
import { run, fail, type Peer } from "./relay";
type Device = { id: string; name: string; account: string; token: string };
type Connection = { device: Device; peer?: Peer };
export function gateway(
  path: string,
  platform: string,
  credential: string,
  port = 0,
) {
  key.parse(credential);
  label.parse(platform);
  const db = new Database(path);
  db.run(
    "CREATE TABLE IF NOT EXISTS devices(id TEXT PRIMARY KEY,name TEXT,account TEXT,token TEXT UNIQUE,api TEXT UNIQUE,platform TEXT)",
  );
  const devices = db.query<Device, [string, string]>(
    "SELECT * FROM devices WHERE account=? AND platform=?",
  );
  const byToken = db.query<Device, [string, string]>(
    "SELECT * FROM devices WHERE token=? AND platform=?",
  );
  const byApi = db.query<Device, [string, string]>(
    "SELECT * FROM devices WHERE api=? AND platform=?",
  );
  const pending = new Map<
    string,
    { expires: number; code: string; name: string; account?: string }
  >();
  const peers = new Map<string, Peer>();
  const limits = new Map<string, number>();
  function allowed(id: string, max: number) {
    const n = (limits.get(id) ?? 0) + 1;
    if (n > max || limits.size > 10000) return false;
    limits.set(id, n);
    return true;
  }
  const tick = setInterval(() => {
    limits.clear();
    for (const [k, v] of pending)
      if (v.expires <= Date.now()) pending.delete(k);
  }, 60000);
  const server = Bun.serve<Connection>({
    port,
    hostname: "127.0.0.1",
    maxRequestBodySize: bytes * 2,
    idleTimeout: 150,
    async fetch(req, s) {
      try {
        const route = req.method + " " + new URL(req.url).pathname;
        const bearer = req.headers
          .get("authorization")
          ?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
        if (!bearer || req.headers.has("origin"))
          return fail("Unauthorized", 401);
        const token = hash(bearer);
        const admin = timingSafeEqual(
          Buffer.from(bearer),
          Buffer.from(credential),
        );
        const account = admin
          ? label.parse(req.headers.get("x-account"))
          : undefined;
        const device = byToken.get(token, platform);
        const scope = byApi.get(token, platform);
        const denied = () => fail("Unavailable", 403);
        if (
          !allowed("all", 6000) ||
          !allowed(
            "account:" +
              (account ??
                device?.account ??
                scope?.account ??
                (pending.has(token) ? token : "public")),
            120,
          )
        )
          return fail("Rate limited", 429);
        if (route === "POST /pair" && !device && !admin && !scope) {
          const { name } = z
            .strictObject({ name: label })
            .parse(await req.json());
          if (
            pending.size >= 512 ||
            pending.has(token) ||
            byToken.get(token, platform)
          )
            return denied();
          const code = randomBytes(6).toString("hex").toUpperCase();
          pending.set(token, { code, name, expires: Date.now() + 300000 });
          return Response.json({ code, platform });
        }
        if (route === "POST /claim" && account) {
          if (!allowed("claim:" + account, 6))
            return fail("Too many attempts", 429);
          const { code } = z
            .strictObject({ code: z.string().regex(/^[A-F0-9]{12}$/) })
            .parse(await req.json());
          const p = [...pending.values()].find(
            (p) => p.code === code && !p.account && p.expires > Date.now(),
          );
          if (!p) return denied();
          p.account = account;
          return Response.json({ name: p.name });
        }
        const p = pending.get(token);
        if (p && p.expires > Date.now()) {
          if (route === "GET /pending")
            return Response.json({ platform, account: p.account ?? null });
          if (route === "POST /approve" && p.account) {
            const body = z
              .strictObject({ account: label, platform: label })
              .parse(await req.json());
            if (
              body.account !== p.account ||
              body.platform !== platform ||
              pending.get(token) !== p ||
              p.expires <= Date.now() ||
              devices.all(p.account, platform).length >= 8
            )
              return denied();
            pending.delete(token);
            const id = randomUUID();
            db.run("INSERT INTO devices VALUES(?,?,?,?,NULL,?)", [
              id,
              p.name,
              p.account,
              token,
              platform,
            ]);
            return Response.json({ id });
          }
        }
        if (!admin && !scope && route === "GET /binding")
          return Response.json({ bound: !!device });
        if (!admin && !scope && route === "DELETE /device" && !device) {
          pending.delete(token);
          return Response.json({ revoked: true });
        }
        if (device && route === "GET /connect") {
          if (peers.size >= 512 && !peers.has(device.id))
            return fail("Relay full", 503);
          if (s.upgrade(req, { data: { device } })) return;
          return denied();
        }
        if (device && route === "POST /api-key") {
          const api = secret();
          db.run("UPDATE devices SET api=? WHERE id=?", [hash(api), device.id]);
          peers.get(device.id)?.job?.stop("Key rotated");
          return Response.json({ api });
        }
        const list = account
          ? devices.all(account, platform)
          : scope
            ? [scope]
            : [];
        if (route === "DELETE /device" && (device || account)) {
          const target =
            device ?? list.find((x) => x.id === req.headers.get("x-device"));
          if (!target) return denied();
          db.run("DELETE FROM devices WHERE id=?", [target.id]);
          peers.get(target.id)?.close();
          return Response.json({ revoked: true });
        }
        if (!account && !scope) return denied();
        if (route === "GET /devices" && account)
          return Response.json(
            list.map(({ id, name }) => ({
              id,
              name,
              online: !!peers.get(id)?.max,
            })),
          );
        if (route === "GET /v1/models")
          return Response.json({
            object: "list",
            data: list.flatMap(({ id, name }) => {
              const peer = peers.get(id);
              return (
                peer?.models.map((model) => ({
                  id: id + "/" + model,
                  object: "model",
                  owned_by: name,
                  max_tokens: peer.max,
                })) ?? []
              );
            }),
          });
        if (route === "POST /v1/chat/completions") {
          const raw = await req.arrayBuffer();
          if (raw.byteLength > bytes) return fail("Request too large", 413);
          const body = chat.parse(
            JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw)),
          );
          const target = list.find((d) => body.model.startsWith(d.id + "/"));
          if (
            !target ||
            !byToken.get(target.token, platform) ||
            (scope && byApi.get(token, platform)?.id !== target.id)
          )
            return denied();
          const peer = peers.get(target.id);
          if (!peer?.models.includes(body.model.slice(37)))
            return fail("Computer or model offline", 503);
          if (!allowed("jobs:" + target.account, 30))
            return fail("Generation quota", 429);
          return run(peer, body, req.signal);
        }
        return denied();
      } catch {
        return fail("Invalid request");
      }
    },
    websocket: {
      maxPayloadLength: bytes,
      backpressureLimit: bytes,
      closeOnBackpressureLimit: true,
      idleTimeout: 45,
      sendPings: true,
      open(ws) {
        const d = ws.data.device;
        if (!byToken.get(d.token, platform)) return ws.close();
        if (peers.size >= 512 && !peers.has(d.id)) return ws.close();
        peers.get(d.id)?.close();
        const peer: Peer = {
          session: randomUUID(),
          models: [],
          max: 0,
          send(data) {
            ws.send(JSON.stringify({ ...data, session: peer.session }));
          },
          close() {
            if (peers.get(d.id) === peer) {
              peers.delete(d.id);
              peer.job?.stop("Disconnected");
            }
            ws.close();
          },
        };
        peers.set(d.id, peer);
        ws.data.peer = peer;
        peer.send({ op: "hello", v: 1, platform, account: d.account });
      },
      message(ws, raw) {
        const peer = ws.data.peer;
        if (!peer || peers.get(ws.data.device.id) !== peer) return ws.close();
        try {
          const msg = event.parse(JSON.parse(String(raw)));
          if (
            msg.session !== peer.session ||
            !allowed("ws:" + peer.session, 80000)
          )
            return peer.close();
          if (msg.op === "inventory") {
            if (peer.max) return peer.close();
            peer.models = msg.models;
            peer.max = msg.max_tokens;
          } else peer.job?.receive(msg);
        } catch {
          peer.close();
        }
      },
      close(ws) {
        ws.data.peer?.close();
      },
    },
  });
  return {
    url: server.url.origin,
    stop() {
      clearInterval(tick);
      server.stop(true);
      db.close();
    },
  };
}
if (import.meta.main)
  console.log(
    gateway(
      "bridge.sqlite",
      process.env.PLATFORM ?? "RoleCall",
      process.env.PLATFORM_KEY ?? "",
      Number(process.env.PORT ?? 8743),
    ).url,
  );
