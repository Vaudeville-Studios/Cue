import type { Database } from "bun:sqlite";
import { z } from "zod";
import type { Peer } from "./relay";

const state = z.strictObject({
  pairing: z.boolean(),
  generation: z.boolean(),
  blockedVersions: z.array(z.string().min(1).max(64)).max(128),
});
const account = z.string().regex(/^[a-f0-9]{64}$/);
const action = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("status") }),
  z.strictObject({ op: z.literal("configure"), settings: state }),
  z.strictObject({ op: z.literal("suspend"), account, blocked: z.boolean() }),
  z.strictObject({ op: z.literal("disconnect"), id: z.uuid() }),
  z.strictObject({ op: z.literal("disconnectAll") }),
]);

export function safety(
  db: Database,
  initiallyEnabled: boolean,
  peers: Map<string, Peer>,
  pending: Map<string, { account?: string }>,
) {
  db.run(
    "CREATE TABLE IF NOT EXISTS safety(id INTEGER PRIMARY KEY CHECK(id=1), settings TEXT NOT NULL)",
  );
  db.run("CREATE TABLE IF NOT EXISTS suspended(account TEXT PRIMARY KEY)");
  const stored = db
    .query<{ settings: string }, []>("SELECT settings FROM safety WHERE id=1")
    .get();
  let settings = stored
    ? state.parse(JSON.parse(stored.settings))
    : {
        pairing: initiallyEnabled,
        generation: initiallyEnabled,
        blockedVersions: [] as string[],
      };
  const blocked = db.query("SELECT 1 FROM suspended WHERE account=?");
  const suspended = (account: string) => !!blocked.get(account);
  const disconnect = (id: string) => {
    db.run("DELETE FROM devices WHERE id=?", [id]);
    peers.get(id)?.close();
  };
  function apply(raw: unknown) {
    const command = action.parse(raw);
    switch (command.op) {
      case "configure": {
        const next = command.settings;
        db.run("INSERT OR REPLACE INTO safety VALUES(1,?)", [
          JSON.stringify(next),
        ]);
        const versionsChanged =
          JSON.stringify(settings.blockedVersions) !==
          JSON.stringify(next.blockedVersions);
        settings = next;
        if (!settings.pairing || versionsChanged) pending.clear();
        if (!settings.generation || versionsChanged)
          for (const p of peers.values()) p.close();
        break;
      }
      case "suspend":
        if (command.blocked) {
          db.run("INSERT OR IGNORE INTO suspended VALUES(?)", [
            command.account,
          ]);
          for (const [key, offer] of pending)
            if (offer.account === command.account) pending.delete(key);
          for (const row of db
            .query<{ id: string }, [string]>(
              "SELECT id FROM devices WHERE account=?",
            )
            .all(command.account))
            disconnect(row.id);
        } else
          db.run("DELETE FROM suspended WHERE account=?", [command.account]);
        break;
      case "disconnect":
        disconnect(command.id);
        break;
      case "disconnectAll":
        db.run("DELETE FROM devices");
        pending.clear();
        for (const peer of peers.values()) peer.close();
        break;
      case "status":
        break;
    }
    return Response.json(
      {
        settings,
        connected: peers.size,
        jobs: [...peers.values()].reduce((total, p) => total + p.jobs.size, 0),
        pending: pending.size,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
  return {
    apply,
    suspended,
    disconnect,
    get pairing() {
      return settings.pairing;
    },
    get generation() {
      return settings.generation;
    },
    versionAllowed: (v: string) => !settings.blockedVersions.includes(v),
  };
}
