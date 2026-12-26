import { randomBytes, createPublicKey } from "node:crypto";
import { z } from "zod";
import { studio } from "../desktop/private-inventory";
import { label, pairingCode, accentColor, identity } from "../shared/protocol";
import { fail } from "./relay";
import type { Database } from "bun:sqlite";
import type { policy } from "./policy";
import type { safety } from "./safety";

export function enrollment(
  db: Database,
  platform: string,
  config: z.output<typeof policy>,
) {
  if (
    !db
      .query("PRAGMA table_info(devices)")
      .all()
      .some((row) => (row as { name: string }).name === "approved")
  )
    db.run(
      "ALTER TABLE devices ADD COLUMN approved INTEGER NOT NULL DEFAULT 0",
    );
  const pending = new Map<
    string,
    {
      id: string;
      publicKey: string;
      expires: number;
      source: string;
      code: string;
      name: string;
      account?: string;
      accent?: string;
      confirmed?: boolean;
    }
  >();
  async function handle(
    req: Request,
    route: string,
    account: string | undefined,
    token: string,
    raw: string,
    source: string,
    control: ReturnType<typeof safety>,
    allowed: (name: string, limit: number) => boolean,
  ) {
    const denied = () => fail("Unavailable", 403);
    if (route === "POST /pair" && !account) {
      const { id, publicKey } = z
        .strictObject({
          name: label,
          twoPhase: z.literal(true),
          id: z.uuid(),
          publicKey: z.string().min(1).max(1024),
        })
        .parse(JSON.parse(raw));
      if (
        !control.pairing ||
        pending.size >= config.pending ||
        pending.has(token) ||
        [...pending.values()].some((p) => p.id === id) ||
        db.query("SELECT id FROM devices WHERE id=?").get(id) ||
        db.query("SELECT id FROM devices WHERE token=?").get(token)
      )
        return denied();
      let active = 0;
      for (const p of pending.values())
        if (p.source === source && p.expires > Date.now() && ++active >= 3)
          return fail("Finish or cancel an existing request", 429);
      if (!publicKey.startsWith("-----BEGIN PUBLIC KEY-----\n"))
        return fail("Invalid device key");
      const key = createPublicKey(publicKey);
      const canonical = key
        .export({ type: "spki", format: "pem" })
        .toString()
        .trimEnd();
      if (
        key.asymmetricKeyType !== "ec" ||
        key.asymmetricKeyDetails?.namedCurve !== "prime256v1" ||
        (canonical !== publicKey && canonical + "\n" !== publicKey)
      )
        return fail("Invalid device key");
      const code = randomBytes(6).toString("hex").toUpperCase();
      pending.set(token, {
        source,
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
        .parse(JSON.parse(raw));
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
    if (route === "POST /confirm" && account) {
      const { id, publicKey } = z
        .strictObject({ id: z.uuid(), publicKey: z.string().min(1).max(1024) })
        .parse(JSON.parse(raw));
      const offer = [...pending.values()].find((p) => p.id === id);
      if (
        !offer ||
        offer.confirmed ||
        offer.account !== account ||
        offer.publicKey !== publicKey ||
        offer.expires <= Date.now()
      )
        return denied();
      offer.confirmed = true;
      return Response.json({ id, confirmed: true });
    }
    const p = pending.get(token);
    if (p && p.expires > Date.now()) {
      if (route === "GET /pending")
        return Response.json({
          confirmed: p.confirmed === true,
          platform,
          account: p.account ?? null,
          accent:
            p.confirmed && req.headers.get("x-cue-accent") === "hex"
              ? p.accent
              : undefined,
        });
      if (route === "POST /approve" && p.account) {
        if (!p.confirmed) return denied();
        const body = identity.parse(JSON.parse(raw));
        if (
          !control.pairing ||
          control.suspended(p.account) ||
          body.account !== p.account ||
          body.platform !== platform ||
          pending.get(token) !== p ||
          p.expires <= Date.now() ||
          db
            .query("SELECT id FROM devices WHERE account=? AND platform=?")
            .all(p.account, platform).length >= config.devices
        )
          return denied();
        pending.delete(token);
        const id = p.id;
        db.run(
          "INSERT INTO devices(id,name,account,token,platform,approved) VALUES(?,?,?,?,?,1)",
          [id, p.name, p.account, token, platform],
        );
        return Response.json({ id });
      }
    }
  }
  return { pending, handle };
}
