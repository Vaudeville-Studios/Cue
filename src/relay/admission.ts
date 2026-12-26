import { managementBytes } from "../shared/protocol";
import { isIP } from "node:net";
import { fail } from "./relay";
import { KiB } from "../shared/limits";

export const safetyBytes = 128 * KiB;

// Railway supplies X-Real-IP at its public ingress. Direct instances use the socket only.
export function clientAddress(
  req: Request,
  socket: string | undefined,
  railway: boolean,
) {
  const remote = railway ? req.headers.get("x-real-ip") : socket;
  return remote && isIP(remote) ? remote : "unknown";
}

type Bucket = { credit: number; at: number };
function spend(bucket: Bucket, now: number, rate: number, burst: number) {
  bucket.credit = Math.min(
    burst,
    bucket.credit + (Math.max(0, now - bucket.at) * rate) / 60000,
  );
  bucket.at = now;
  if (bucket.credit < 1) return false;
  bucket.credit--;
  return true;
}

export function admission(
  globalPerMinute: number,
  clock = () => performance.now(),
) {
  function lane(
    rate: number,
    burst: number,
    perSource: number,
    sourceBurst: number,
    concurrent: number,
  ) {
    const total = { credit: burst, at: clock() };
    const sources = new Map<string, Bucket>();
    let sweep = clock(),
      reading = 0;
    return async (req: Request, source: string, limit: number) => {
      const now = clock();
      if (now - sweep >= 60000) {
        sweep = now;
        for (const [id, b] of sources)
          if (now - b.at >= 60000) sources.delete(id);
      }
      const reject = () => fail("Rate limited", 429);
      if (reading >= concurrent) return reject();
      let bucket = sources.get(source);
      if (!bucket) {
        if (sources.size >= 4096) return reject();
        bucket = { credit: sourceBurst, at: now };
      }
      if (
        !spend(bucket, now, perSource, sourceBurst) ||
        !spend(total, now, rate, burst)
      )
        return reject();
      sources.set(source, bucket);
      if (!limit) return "";
      reading++;
      try {
        return await readBody(req, limit);
      } finally {
        reading--;
      }
    };
  }
  const standard = Math.max(1, Math.ceil(globalPerMinute / 10));
  const pair = lane(
    Math.min(90, globalPerMinute),
    Math.min(12, globalPerMinute),
    6,
    5,
    12,
  );
  const recovery = lane(600, 60, 120, 20, 16);
  const device = lane(globalPerMinute, standard, 240, 40, 32);
  const platform = lane(
    globalPerMinute,
    standard,
    globalPerMinute,
    standard,
    32,
  );
  const generation = lane(
    globalPerMinute,
    standard,
    globalPerMinute,
    standard,
    16,
  );
  return (
    req: Request,
    route: string,
    source: string,
    signed: boolean,
    bytes: number,
  ) => {
    const cleanup =
      route === "POST /safety" ||
      route === "DELETE /device" ||
      route === "POST /devices";
    const chat = route === "POST /v1/chat/completions";
    const gate =
      route === "POST /pair"
        ? pair
        : cleanup
          ? recovery
          : chat
            ? generation
            : signed
              ? platform
              : device;
    const limit =
      req.method !== "POST"
        ? 0
        : chat
          ? bytes
          : route === "POST /bindings"
            ? 64 * KiB
            : route === "POST /safety"
              ? safetyBytes
              : managementBytes;
    return gate(req, source, limit);
  };
}

async function readBody(req: Request, limit: number) {
  const type = req.headers.get("content-type") ?? "";
  if (
    req.headers.has("content-encoding") ||
    !/^application\/json(;\s*charset=utf-8)?$/i.test(type)
  )
    return fail("Unsupported request format", 415);
  const size = Number(req.headers.get("content-length"));
  if (!Number.isSafeInteger(size) || size <= 0 || !req.body)
    return fail("Invalid body length");
  if (size > limit) return fail("Request too large", 413);
  const reader = req.body.getReader();
  let expired = false;
  const timer = setTimeout(() => {
    expired = true;
    void reader.cancel().catch(() => {});
  }, 10000);
  try {
    const body = new Uint8Array(size);
    let offset = 0;
    for (;;) {
      const chunk = await reader.read();
      if (expired) return fail("Request timed out", 408);
      if (chunk.done) break;
      if (offset + chunk.value.byteLength > size) {
        void reader.cancel().catch(() => {});
        return fail("Invalid body length");
      }
      body.set(chunk.value, offset);
      offset += chunk.value.byteLength;
    }
    if (offset !== size) return fail("Invalid body length");
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
      body,
    );
  } finally {
    clearTimeout(timer);
    reader.releaseLock();
  }
}
