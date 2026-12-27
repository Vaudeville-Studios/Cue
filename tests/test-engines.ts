import { catalog } from "../src/shared/catalog";
import { decoder } from "../src/desktop/decoder";
import { adapters as create } from "../src/desktop/engine";

export function adapters(
  request?: Parameters<typeof create>[0],
  policy?: Parameters<typeof create>[1],
  start = decoder,
) {
  return create(request, policy, start);
}

export async function configureTestEngines(
  client: ReturnType<typeof adapters>,
) {
  await client.local.restore({
    load: async () =>
      JSON.stringify(
        ["lmstudio", "ollama"].map((engine) => ({
          engine,
          port: catalog[engine].port,
        })),
      ),
    store: async () => {},
  });
  return client;
}
