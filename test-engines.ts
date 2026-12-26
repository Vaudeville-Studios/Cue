import { catalog } from "./catalog";
import type { adapters } from "./engine";

export async function configureTestEngines(client: ReturnType<typeof adapters>) {
  await client.local.restore({
    load: async () => JSON.stringify(["lmstudio", "ollama"].map(engine => ({ engine, port: catalog[engine].port }))),
    store: async () => {},
  });
  return client;
}
