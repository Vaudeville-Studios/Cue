import { brand } from "../shared/brand";
import type { Vault } from "./profiles";
export function vault(name: string): Vault {
  const entry = { service: brand.service, name };
  return {
    load: () => Bun.secrets.get(entry),
    store: async (value: string | null) => {
      if (value) await Bun.secrets.set({ ...entry, value });
      else await Bun.secrets.delete(entry);
    },
  };
}
