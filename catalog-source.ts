import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
export function definitions() {
  const dir = join(import.meta.dir, "engines");
  const definition = z.strictObject({
    label: z.string().regex(/^[a-zA-Z0-9 .+_-]+$/),
    port: z.int().min(1).max(65535),
    automatic: z.boolean().default(false),
  });
  const result: Record<string, z.infer<typeof definition>> = {};
  for (const file of readdirSync(dir).sort()) {
    if (!file.endsWith(".json")) continue;
    const name = file.slice(0, -5);
    if (!/^[a-z]+$/.test(name) || name in result)
      throw Error("Invalid engine ID " + name);
    const row = definition.parse(
      JSON.parse(readFileSync(join(dir, file), "utf8")),
    );
    if (row.automatic && !["lmstudio", "ollama"].includes(name))
      throw Error("Additional engines must be opt-in");
    result[name] = row;
  }
  return result;
}
