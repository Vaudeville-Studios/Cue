import { brand } from "../shared/brand";
import type { Vault } from "./profiles";
declare const RELAY_ORIGIN: string;

export function vaults(client: "desktop" | "terminal") {
  const terminal = client === "terminal";
  return {
    engines: vault(terminal ? "terminal-engines" : "local-engines"),
    pair: vault(terminal ? "terminal:" + RELAY_ORIGIN : RELAY_ORIGIN),
  };
}

function vault(name: string): Vault {
  const entry = { service: brand.service, name };
  return {
    load: () => Bun.secrets.get(entry),
    store: async (value: string | null) => {
      if (value) await Bun.secrets.set({ ...entry, value });
      else await Bun.secrets.delete(entry);
    },
  };
}
