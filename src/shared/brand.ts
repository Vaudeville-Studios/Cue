import { z } from "zod";
import config from "../../branding/brand.json";
const title = z
  .string()
  .regex(/^[\p{L}\p{N}][\p{L}\p{N} ._-]*[\p{L}\p{N}]$|^[\p{L}\p{N}]$/u);
export function readBrand(value: unknown) {
  const brand = z
    .strictObject({
      name: title.refine(
        (s) => !/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s),
      ),
      publisher: title,
      mark: title,
      identifier: z.string().regex(/^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+$/),
    })
    .parse(value);
  // Preserve bindings and sign-in settings for existing Cue installs.
  const original = brand.identifier === "com.rolecallstudios.cue";
  return {
    ...brand,
    service: original ? "Cue" : brand.identifier,
    login: original ? "RoleCallStudios.Cue" : brand.identifier,
    port: original ? 37641 : 0,
  };
}
export const brand = readBrand(config);
