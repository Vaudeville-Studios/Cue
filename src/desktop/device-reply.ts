import { z } from "zod";
import {
  claim,
  offer,
  deviceRequests,
  managementBytes,
} from "../shared/protocol";

export const receipts = {
  "/pair": offer,
  "/pending": claim,
  "/approve": z.strictObject({ id: z.uuid() }),
  "/binding": z.strictObject({ bound: z.boolean() }),
  "/renew": z.strictObject({ renewed: z.literal(true) }),
  "/device": z.strictObject({ revoked: z.literal(true) }),
  "/api-key": z.strictObject({ rotated: z.literal(true) }),
} satisfies Record<keyof typeof deviceRequests, z.ZodType>;

export const deviceReply = z.strictObject({
  op: z.literal("receipt"),
  path: z.enum(Object.keys(receipts) as (keyof typeof receipts)[]),
  json: z.string().max(managementBytes),
});
export function inspectReceipt(input: unknown) {
  const { path, json } = deviceReply.parse(input);
  const value: unknown = JSON.parse(json);
  receipts[path].parse(value);
  return value;
}
