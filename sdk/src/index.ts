import { createPrivateKey, randomUUID, sign } from "node:crypto";
import { z } from "zod";
import {
  chat,
  finish,
  label,
  budget,
  pairingCode,
  origin,
  outputLimit,
  usage,
} from "./schema.js";
import { signingPayload } from "./signing.js";
import { defaults, KiB } from "./limits.js";

export interface Options {
  origin: string;
  privateKey: string;
  maxResponseKiB?: number;
  transport?: (url: string, init: RequestInit) => Promise<Response>;
}
export class CueError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "CueError";
  }
}
const claimed = z.strictObject({
  id: z.uuid(),
  name: label,
  publicKey: z.string(),
});
export { openInventory, openLabels } from "./inventory.js";
const devices = z.array(
  claimed
    .omit({ publicKey: true })
    .extend({ online: z.boolean(), labels: z.string().optional() }),
);
const models = z.strictObject({
  object: z.literal("list"),
  data: z.array(
    z.strictObject({
      id: chat.shape.model.min(1),
      object: z.literal("model"),
      owned_by: label,
      max_tokens: outputLimit,
      limits: budget,
    }),
  ),
});
const base = z.strictObject({
  id: z.string(),
  model: chat.shape.model,
  created: z.int(),
});

const completion = base.extend({
  object: z.literal("chat.completion"),
  usage: usage.optional(),
  choices: z.tuple([
    z.strictObject({
      index: z.literal(0),
      finish_reason: finish,
      message: z.strictObject({
        role: z.literal("assistant"),
        content: z.string(),
      }),
    }),
  ]),
});
const chunk = base
  .extend({
    object: z.literal("chat.completion.chunk"),
    choices: z.tuple([
      z.strictObject({
        index: z.literal(0),
        delta: z.strictObject({ content: z.string().optional() }),
        finish_reason: finish.nullable(),
      }),
    ]),
  })
  .or(
    base.extend({
      object: z.literal("chat.completion.chunk"),
      choices: z.tuple([]),
      usage,
    }),
  );
const input = chat.omit({ stream: true });
export type Generation = z.input<typeof input>;
function decode<T>(schema: z.ZodType<T>, text: string): T {
  try {
    return schema.parse(JSON.parse(text));
  } catch {
    throw new CueError(502, "Invalid Cue response");
  }
}
async function* read(response: Response, max: number) {
  if (!response.body) throw new CueError(502, "Empty Cue response");
  const reader = response.body.getReader(),
    decoder = new TextDecoder("utf8", { fatal: true });
  let bytes = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if ((bytes += value.length) > max)
        throw new CueError(502, "Cue response limit exceeded");
      yield decoder.decode(value, { stream: true });
    }
    yield decoder.decode();
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
function client(config: Options) {
  const url = origin(config.origin);
  const key = createPrivateKey({
    key: Buffer.from(config.privateKey, "base64"),
    type: "pkcs8",
    format: "der",
  });
  if (key.asymmetricKeyType !== "ed25519") throw Error("Expected Ed25519");
  const max =
    budget.shape.responseKiB.parse(
      config.maxResponseKiB ?? defaults.responseKiB,
    ) * KiB;
  const send = config.transport ?? fetch;
  async function request(
    account: string,
    path: string,
    signal?: AbortSignal,
    body = "",
    device?: string,
  ) {
    if (!/^[!-~]+$/.test(label.parse(account)))
      throw Error("Use an opaque ASCII account ID");
    const method = device ? "DELETE" : body ? "POST" : "GET",
      time = String(Math.floor(Date.now() / 1000)),
      nonce = randomUUID();
    const payload = signingPayload(
      url,
      method,
      path,
      account,
      device ?? null,
      time,
      nonce,
      body,
    );
    const response = await send(url + path, {
      method,
      signal,
      redirect: "error",
      cache: "no-store",
      body: body || undefined,
      headers: {
        "Content-Type": "application/json",
        "X-Account": account,
        "X-Cue-Issued": time,
        "X-Cue-Nonce": nonce,
        ...(device ? { "X-Device": device } : {}),
        Authorization:
          "Cue " + sign(null, Buffer.from(payload), key).toString("base64url"),
      },
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new CueError(response.status, "Cue request failed");
    }
    return read(response, max);
  }
  async function json<T>(
    schema: z.ZodType<T>,
    ...args: Parameters<typeof request>
  ) {
    let text = "";
    for await (const part of await request(...args)) text += part;
    return decode(schema, text);
  }
  return { request, json };
}
export function management(config: Options) {
  const { json } = client(config);
  return {
    claim: (account: string, code: string, signal?: AbortSignal) =>
      json(
        claimed,
        account,
        "/claim",
        signal,
        JSON.stringify({ code: pairingCode.parse(code) }),
      ),
    confirm: (account:string, id:string, publicKey:string, signal?:AbortSignal) =>
      json(z.strictObject({id:z.literal(id),confirmed:z.literal(true)}), account,"/confirm",signal,JSON.stringify({id,publicKey})),
    devices: (account: string, signal?: AbortSignal) =>
      json(devices, account, "/devices", signal),
    models: async (account: string, signal?: AbortSignal) =>
      (await json(models, account, "/v1/models", signal)).data,
    revokeAll: (account: string, signal?: AbortSignal) =>
      json(
        z.strictObject({ revoked: z.literal(true) }),
        account,
        "/devices",
        signal,
        JSON.stringify({ revokeAll: true }),
      ),
    revoke: (account: string, id: string, signal?: AbortSignal) =>
      json(
        z.strictObject({ revoked: z.literal(true) }),
        account,
        "/device",
        signal,
        "",
        z.uuid().parse(id),
      ),
  };
}

export { comparison } from "./signing.js";
import { CompactEncrypt, compactDecrypt, importSPKI } from "jose";
import { randomBytes } from "node:crypto";
const enc = "A256GCM";
const event = z.union([
  z.strictObject({ sequence: z.int(), text: z.string() }),
  z.strictObject({
    sequence: z.int(),
    end: z.strictObject({ reason: finish, usage: usage.optional() }),
  }),
]);
export function generation(
  config: Options & {
    pinnedKey: (account: string, device: string) => Promise<string>;
  },
) {
  const { request } = client(config);
  async function* stream(
    account: string,
    job: Generation,
    signal?: AbortSignal,
  ): AsyncGenerator<z.infer<typeof chunk>> {
    const parsed = input.parse(job);
    const device = z.uuid().parse(parsed.model.split("/")[0]);
    const key = await importSPKI(
      await config.pinnedKey(account, device),
      "ECDH-ES",
    );
    const reply = randomBytes(32);
    const ciphertext = await new CompactEncrypt(
      Buffer.from(
        JSON.stringify({
          messages: parsed.messages,
          reply: reply.toString("hex"),
        }),
      ),
    )
      .setProtectedHeader({ alg: "ECDH-ES", enc })
      .encrypt(key);
    const parts = await request(
      account,
      "/v1/chat/completions",
      signal,
      JSON.stringify({
        ...parsed,
        stream: true,
        stream_options: { include_usage: false },
        messages: [{ role: "user", content: "cue-jwe:" + ciphertext }],
      }),
    );
    let buffer = "",
      sequence = 0;
    let end:
      | { reason: z.infer<typeof finish>; usage?: z.infer<typeof usage> }
      | undefined;
    let terminal: z.infer<typeof chunk> | undefined;
    for await (const part of parts) {
      const lines = (buffer + part).split("\n");
      buffer = lines.pop()!;
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const raw = line.slice(5).trim();
        if (raw === "[DONE]" && terminal && end) {
          yield terminal;
          if (parsed.stream_options?.include_usage && end.usage)
            yield { ...terminal, choices: [], usage: end.usage };
          return;
        }
        const frame = decode(chunk, raw),
          choice = frame.choices[0];
        if (frame.model !== parsed.model || !choice || terminal)
          throw new CueError(502, "Invalid Cue stream");
        if (
          end &&
          choice.finish_reason === end.reason &&
          choice.delta.content === undefined
        ) {
          terminal = frame;
          continue;
        }
        if (end || !choice.delta.content || choice.finish_reason)
          throw new CueError(502, "Unexpected Cue frame");
        const { plaintext } = await compactDecrypt(
          choice.delta.content,
          reply,
          {
            keyManagementAlgorithms: ["dir"],
            contentEncryptionAlgorithms: [enc],
          },
        ).catch(() => {
          throw new CueError(502, "Invalid encrypted response");
        });
        const item = decode(event, Buffer.from(plaintext).toString());
        if (item.sequence !== sequence++)
          throw new CueError(502, "Unexpected frame order");
        if ("end" in item) end = item.end;
        else {
          choice.delta.content = item.text;
          yield frame;
        }
      }
    }
    throw new CueError(502, "Incomplete Cue stream");
  }
  return {
    stream,
    async complete(account: string, job: Generation, signal?: AbortSignal) {
      let content = "",
        reason,
        stats,
        meta;
      for await (const frame of stream(
        account,
        { ...job, stream_options: { include_usage: true } },
        signal,
      )) {
        const { id, model, created } = frame;
        meta = { id, model, created };
        if ("usage" in frame) stats = frame.usage;
        else {
          content += frame.choices[0].delta.content ?? "";
          reason = frame.choices[0].finish_reason;
        }
      }
      return completion.parse({
        ...meta,
        object: "chat.completion",
        usage: stats,
        choices: [
          {
            index: 0,
            finish_reason: reason,
            message: { role: "assistant", content },
          },
        ],
      });
    },
  };
}
