import { z } from "zod";
import { command, identity, outputLimit, event } from "../shared/protocol";
import { effective, KiB } from "../shared/limits";

const inventory = event.options[0];
export const scope = identity.extend({
  routes: inventory.shape.models,
  local: inventory.shape.limits.unwrap(),
  limit: outputLimit,
  privateMode: z.boolean(),
  requests: z.int().positive(),
});
export type Scope = z.infer<typeof scope>;

// Each side owns its own copy. A compromised worker cannot widen its grant.
export function sessionPolicy(input: Scope) {
  const grant = scope.parse(input);
  const routes = new Set(grant.routes);
  const seen = new Set<string>();
  let session = "",
    limits = grant.local;
  return (value: unknown) => {
    const frame = command.parse(value);
    if (frame.op === "hello") {
      if (
        session ||
        frame.account !== grant.account ||
        frame.platform !== grant.platform
      )
        throw Error("Invalid handshake");
      session = frame.session;
      limits = effective(grant.local, frame.limits);
      return { frame, limits, allowed: routes.size <= limits.maxModels };
    }
    if (frame.session !== session) throw Error("Invalid session");
    if (frame.op !== "generate_text") return { frame, limits, allowed: true };
    const { id, body, proof, deadline } = frame;
    if (seen.has(id) || seen.size >= grant.requests)
      throw Error("Session request rejected");
    seen.add(id);
    const allowed =
      routes.size <= limits.maxModels &&
      routes.has(body.model) &&
      (!grant.privateMode || !proof || !("app" in proof)) &&
      deadline > Date.now() &&
      body.max_tokens <= grant.limit &&
      Buffer.byteLength(JSON.stringify(body)) <= limits.requestKiB * KiB;
    return { frame, limits, allowed };
  };
}
