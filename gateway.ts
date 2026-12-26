import { safety } from "./safety";
import { studio } from "./private-inventory";
import { authority, type Trust } from "./authority";
import { policy, counters } from "./policy";
import { effective, KiB } from "./limits";
import { Database } from "bun:sqlite";
import { randomUUID, randomBytes } from "node:crypto";
import { z } from "zod";
import {
  pairingCode, accentColor,
  localId,
  identity,
  chat,
  event,
  hash,
  origin,
  label,
  key,
} from "./protocol";
import { run, fail, type Peer } from "./relay";
type Device = { id: string; name: string; account: string; token: string };
type Connection = {
  device: Device;
  peer?: Peer;
  minute?: number;
  frames: number;
};
export function gateway(
  path: string,
  platform: string,
  trust: Trust,
  port = 0,
  settings: z.input<typeof policy> = {},
  hostname: "127.0.0.1" | "0.0.0.0" = "127.0.0.1",
) {
  const config = policy.parse(settings),
    bytes = config.limits.requestKiB * KiB;
  origin(trust.origin);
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
    {
      id: string;
      publicKey: string;
      expires: number;
      code: string;
      name: string;
      account?: string;
      accent?: string;
    }
  >();
  const peers = new Map<string, Peer>();
  const control = safety(db, !trust.operations, peers, pending);
  const allowed = counters(db);
  const authenticate = authority(db, trust, config.signatureSeconds);
  const tick = setInterval(() => {
    for (const [k, v] of pending)
      if (v.expires <= Date.now()) pending.delete(k);
  }, 60000);
  const server = Bun.serve<Connection>({
    port,
    hostname,
    maxRequestBodySize: bytes * 2,
    idleTimeout: config.idleSeconds,
    async fetch(req, s) {
      try {
        const targetUrl = new URL(req.url);
        if (targetUrl.search) return fail("Unexpected query");
        const route = req.method + " " + targetUrl.pathname;
        if (route === "GET /healthz")
          return new Response(null, {
            headers: { "Cache-Control": "no-store" },
          });
        const bearer = req.headers
          .get("authorization")
          ?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
        const path = targetUrl.pathname;
        const unauthorized = () => fail("Unauthorized", 401);
        if (
          req.headers.has("origin") ||
          (!bearer && !req.headers.get("authorization")?.startsWith("Cue "))
        )
          return unauthorized();
        if (!allowed("all", config.globalPerMinute))
          return fail("Rate limited", 429);
        const signedBody = bearer
          ? undefined
          : new TextDecoder("utf8", { fatal: true, ignoreBOM: true }).decode(
              await req.arrayBuffer(),
            );
        const account =
          signedBody === undefined
            ? undefined
            : authenticate(req, path, signedBody);
        if (account && config.privateMode && !/^[a-f0-9]{64}$/.test(account))
          return unauthorized();
        if (!bearer && !account) return unauthorized();
        if (account && route === "POST /safety")
          return control.apply(JSON.parse(signedBody!));
        const version = req.headers.get("x-cue-version") ?? "";
        if (
          bearer &&
          ["POST /pair", "POST /approve", "GET /connect"].includes(route) &&
          (!control.versionAllowed(version) || (config.privateMode && !version))
        )
          return fail("Update Cue", 403);
        if (
          !control.pairing &&
          ["POST /pair", "POST /claim", "POST /approve"].includes(route)
        )
          return fail("Pairing paused", 503);
        if (
          !control.generation &&
          ["GET /connect", "POST /v1/chat/completions"].includes(route)
        )
          return fail("Local inference paused", 503);
        if (
          account &&
          control.suspended(account) &&
          route !== "POST /devices" &&
          route !== "DELETE /device"
        )
          return fail("Unavailable", 403);
        const token = bearer ? hash(bearer) : "";
        const device = byToken.get(token, platform);
        const scope = config.privateMode ? null : byApi.get(token, platform);
        const denied = () => fail("Unavailable", 403);
        if (
          !allowed(
            "account:" +
              (account ??
                device?.account ??
                scope?.account ??
                (pending.has(token) ? token : "public")),
            config.requestsPerMinute,
          )
        )
          return fail("Rate limited", 429);
        if (route === "POST /pair" && !device && !account && !scope) {
          const { id, publicKey } = z
            .strictObject({
              name: label,
              id: z.uuid(),
              publicKey: z.string().min(1),
            })
            .parse(await req.json());
          if (
            !control.pairing ||
            pending.size >= config.pending ||
            pending.has(token) ||
            byToken.get(token, platform)
          )
            return denied();
          const code = randomBytes(6).toString("hex").toUpperCase();
          pending.set(token, {
            publicKey,
            id,
            code,
            name: studio(id),
            expires: Date.now() + config.pairingMinutes * 60000,
          });
          return Response.json({
            code,
            platform,
            minutes: config.pairingMinutes,
          });
        }
        if (route === "POST /claim" && account) {
          if (!allowed("claim:" + account, config.claimsPerMinute))
            return fail("Too many attempts", 429);
          const { code, accent } = z
            .strictObject({ code: pairingCode, accent: accentColor.optional() })
            .parse(JSON.parse(signedBody!));
          const p = [...pending.values()].find(
            (p) => p.code === code && !p.account && p.expires > Date.now(),
          );
          if (!p) return denied();
          p.account = account;
          p.accent = accent;
          return Response.json({
            id: p.id,
            name: p.name,
            publicKey: p.publicKey,
          });
        }
        const p = pending.get(token);
        if (p && p.expires > Date.now()) {
          if (route === "GET /pending")
            return Response.json({
              platform, account: p.account ?? null,
              accent: req.headers.get("x-cue-accent") === "hex" ? p.accent : undefined,
            });
          if (route === "POST /approve" && p.account) {
            const body = identity.parse(await req.json());
            if (
              body.account !== p.account ||
              body.platform !== platform ||
              pending.get(token) !== p ||
              p.expires <= Date.now() ||
              devices.all(p.account, platform).length >= config.devices
            )
              return denied();
            pending.delete(token);
            const id = p.id;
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
        if (!account && !scope && route === "GET /binding")
          return Response.json({ bound: !!device });
        if (!account && !scope && route === "DELETE /device" && !device) {
          pending.delete(token);
          return Response.json({ revoked: true });
        }
        if (device && route === "GET /connect") {
          if (peers.size >= config.sockets && !peers.has(device.id))
            return fail("Relay full", 503);
          if (s.upgrade(req, { data: { device, frames: 0 } })) return;
          return denied();
        }
        if (device && route === "POST /renew") {
          const { digest } = z
            .strictObject({ digest: key })
            .parse(await req.json());
          if (
            token === digest ||
            !db
              .query(
                "UPDATE devices SET token=? WHERE token=? AND id=? AND platform=?",
              )
              .run(digest, token, device.id, platform).changes
          )
            return denied();
          peers.get(device.id)?.close();
          return Response.json({ renewed: true });
        }
        if (device && route === "POST /api-key") {
          if (config.privateMode) return denied();
          const { digest } = z
            .strictObject({ digest: key.nullable() })
            .parse(await req.json());
          if (!byToken.get(token, platform)) return denied();
          db.run("UPDATE devices SET api=? WHERE id=?", [digest, device.id]);
          for (const job of peers.get(device.id)?.jobs.values() ?? [])
            job.stop("Key rotated");
          return Response.json({ rotated: true });
        }
        const list = account
          ? devices.all(account, platform)
          : scope
            ? [scope]
            : [];
        if (
          account &&
          route === "POST /devices" &&
          signedBody === '{"revokeAll":true}'
        ) {
          db.run("DELETE FROM devices WHERE account=? AND platform=?", [
            account,
            platform,
          ]);
          for (const [key, offer] of pending)
            if (offer.account === account) pending.delete(key);
          for (const d of list) peers.get(d.id)?.close();
          return Response.json({ revoked: true });
        }
        if (route === "DELETE /device" && (device || account)) {
          const target =
            device ?? list.find((x) => x.id === req.headers.get("x-device"));
          if (!target) {
            if (!account || !config.privateMode) return denied();
            const id = z.uuid().parse(req.headers.get("x-device"));
            for (const [token, offer] of pending)
              if (offer.account === account && offer.id === id)
                pending.delete(token);
          } else control.disconnect(target.id);
          return Response.json({ revoked: true });
        }
        if (!account && !scope) return denied();
        if (route === "POST /bindings" && account) {
          const pins = z
            .array(z.strictObject({ device_id: z.uuid(), relay_alias: key }))
            .parse(JSON.parse(signedBody!));
          const bound = db.query(
            "SELECT 1 FROM devices WHERE id=? AND account=? AND platform=?",
          );
          return Response.json(
            pins.map((p) => !!bound.get(p.device_id, p.relay_alias, platform)),
          );
        }
        if (route === "GET /devices" && account)
          return Response.json(
            list.map(({ id, name }) => ({
              id,
              name,
              online: !!peers.get(id)?.max,
              labels: peers.get(id)?.labels,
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
                  limits: peer.limits,
                })) ?? []
              );
            }),
          });
        if (route === "POST /v1/chat/completions") {
          const raw =
            signedBody === undefined
              ? await req.arrayBuffer()
              : Buffer.from(signedBody);
          if (raw.byteLength > bytes) return fail("Request too large", 413);
          if (!control.generation) return fail("Paused", 503);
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
          if (!peer?.models.includes(localId(body.model)))
            return fail("Computer or model offline", 503);
          if (raw.byteLength > peer.limits.requestKiB * KiB)
            return fail("Request exceeds computer limit", 413);
          if (!allowed("jobs:" + target.account, config.jobsPerMinute))
            return fail("Generation quota", 429);
          s.timeout(req, 0);
          return run(
            peer,
            body,
            req.signal,
            signedBody === undefined
              ? { app: bearer! }
              : {
                  raw: signedBody,
                  issued: req.headers.get("x-cue-issued")!,
                  nonce: req.headers.get("x-cue-nonce")!,
                  signature: req.headers.get("authorization")!,
                },
          );
        }
        return denied();
      } catch {
        return fail("Invalid request");
      }
    },
    websocket: {
      maxPayloadLength: Math.max(bytes, config.limits.responseKiB * KiB) + KiB,
      backpressureLimit: bytes * config.limits.parallel + KiB,
      closeOnBackpressureLimit: true,
      idleTimeout: config.idleSeconds,
      sendPings: true,
      open(ws) {
        const d = ws.data.device;
        if (!byToken.get(d.token, platform)) return ws.close();
        if (peers.size >= config.sockets && !peers.has(d.id)) return ws.close();
        peers.get(d.id)?.close();
        const peer: Peer = {
          session: randomUUID(),
          models: [],
          max: 0,
          jobs: new Map(),
          limits: config.limits,
          send(data) {
            ws.send(JSON.stringify({ ...data, session: peer.session }));
          },
          close() {
            if (peers.get(d.id) === peer) {
              peers.delete(d.id);
              for (const job of peer.jobs.values()) job.stop("Disconnected");
            }
            ws.close();
          },
        };
        peers.set(d.id, peer);
        ws.data.peer = peer;
        peer.send({
          op: "hello",
          v: 1,
          limits: config.limits,
          platform,
          account: d.account,
        });
      },
      message(ws, raw) {
        const peer = ws.data.peer;
        if (!peer || peers.get(ws.data.device.id) !== peer) return ws.close();
        try {
          const minute = Math.floor(Date.now() / 60000);
          if (ws.data.minute !== minute) {
            ws.data.minute = minute;
            ws.data.frames = 0;
          }
          const msg = event.parse(JSON.parse(String(raw)));
          if (
            msg.session !== peer.session ||
            ++ws.data.frames > config.framesPerMinute
          )
            return peer.close();
          if (msg.op === "inventory") {
            if (peer.max) return peer.close();
            peer.limits = effective(msg.limits, config.limits);
            if (msg.models.length > peer.limits.maxModels) return peer.close();
            if (
              config.privateMode &&
              (!msg.labels ||
                !msg.models.every((id) => /^private\/[a-f0-9]{64}$/.test(id)))
            )
              return peer.close();
            peer.labels = msg.labels;
            peer.models = msg.models;
            peer.max = msg.max_tokens;
          } else peer.jobs.get(msg.id)?.receive(msg);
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
export function startRelay(env: NodeJS.ProcessEnv, railway = false) {
  const settings = policy.parse(JSON.parse(env.CUE_POLICY ?? "{}"));
  const port = z.coerce
    .number()
    .int()
    .min(1)
    .max(65535)
    .parse(railway ? env.PORT : (env.PORT ?? 8743));
  if (
    railway &&
    (!settings.privateMode ||
      !env.CUE_OPERATIONS_PUBLIC ||
      !env.CUE_MANAGEMENT_PUBLIC ||
      !env.CUE_GENERATION_PUBLIC ||
      !env.RAILWAY_PUBLIC_DOMAIN ||
      env.CUE_ORIGIN !== "https://" + env.RAILWAY_PUBLIC_DOMAIN ||
      env.RAILWAY_VOLUME_MOUNT_PATH !== "/data")
  )
    throw Error("Private relay configuration incomplete");
  return gateway(
    railway ? "/data/bridge.sqlite" : "bridge.sqlite",
    env.PLATFORM ?? "RoleCall",
    {
      operations: env.CUE_OPERATIONS_PUBLIC,
      origin: env.CUE_ORIGIN ?? "",
      management: env.CUE_MANAGEMENT_PUBLIC ?? "",
      generation: env.CUE_GENERATION_PUBLIC ?? "",
    },
    port,
    settings,
    railway ? "0.0.0.0" : "127.0.0.1",
  );
}
if (import.meta.main) console.log(startRelay(process.env).url);
