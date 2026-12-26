import { z } from "zod";
import { validEngine, catalog, engineNames, type Engine } from "./catalog";

export const profile = z.strictObject({
  engine: z.string().refine(validEngine),
  port: z.int().min(1).max(65535),
  key: z
    .string()
    .regex(/^[!-~]+$/)
    .optional(),
});
type Profile = z.infer<typeof profile>;
const settings = z
  .array(profile)
  .max(65535)
  .refine(
    (rows) =>
      new Set(rows.map((r) => r.port)).size === rows.length &&
      new Set(rows.map((r) => r.engine)).size === rows.length,
  );
export type Vault = {
  load: () => Promise<string | null>;
  store: (value: string | null) => Promise<void>;
};
export function profiles() {
  let entries: Profile[] = engineNames
    .filter((e) => catalog[e].automatic)
    .map((engine) => ({ engine, port: catalog[engine].port }));
  let vault: Vault | undefined;
  function lookup(name: Engine) {
    const row = entries.find((r) => r.engine === name);
    if (!row) throw Error("Engine disabled");
    return row;
  }
  return {
    async restore(store: Vault) {
      const raw = await store.load();
      if (raw !== null) entries = settings.parse(JSON.parse(raw));
      vault = store;
    },
    async update(engine: Engine, next?: Profile) {
      if (next && next.engine !== engine) throw Error("Engine mismatch");
      if (!vault) throw Error("Credential store unavailable");
      const rows = entries.filter((r) => r.engine !== engine);
      if (next) rows.push(next);
      const saved = settings.parse(rows);
      await vault.store(JSON.stringify(saved));
      entries = saved;
    },
    list: () => entries.map(({ engine, port }) => ({ name: engine, port })),
    lookup,
  };
}
