import { isolatedDecoder } from "../src/desktop/decoder-process";
import { workerName } from "../src/desktop/worker-name";
import { join } from "node:path";
import { catalog } from "../src/shared/catalog";
import { decoder } from "../src/desktop/decoder";
import { adapters as create } from "../src/desktop/engine";

export const testWorkers = isolatedDecoder(
  join(import.meta.dir, "../dist", workerName),
);
export function adapters(
  request?: Parameters<typeof create>[0],
  policy?: Parameters<typeof create>[1],
  start = Object.assign(
    (...args: Parameters<typeof decoder>) => decoder(...args),
    { relay: testWorkers.relay, device: testWorkers.device },
  ),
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
