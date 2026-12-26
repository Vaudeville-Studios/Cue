# Cue SDK

Server-side ESM client for the Cue v1 relay. This AGPL preview is distributed from source. From a prepared Cue checkout, run `npm pack --pack-destination ../dist` inside sdk, then install the resulting .tgz in a Node 22+ or Bun backend. No registry publication is required. See PROTOCOL.md in the repository for an independent HTTP implementation.

## Platform setup

Provision a relay and an HTTPS origin. Register distinct Ed25519 management and generation public keys on the relay. Embed the same generation public key and relay origin in the desktop build. Each service below receives only its own base64 DER PKCS8 private key. Keep keys server-side. Private mode requires a 64-character lowercase hex account pseudonym derived server-side from the authenticated user. Use HMAC-SHA256 with a dedicated secret and a deployment-specific namespace. Keep the mapping off the relay. Never accept a caller-supplied account ID or signing destination.

```ts
import { management, comparison } from "@cue/sdk";

const api = management({origin: process.env.CUE_ORIGIN!, privateKey: process.env.CUE_MANAGEMENT_PRIVATE!});
export async function pair(account: string, code: string, signal: AbortSignal) {
  const {id,name,publicKey} = await api.claim(account, code, signal);
  // Stage the key in private server storage pending explicit user confirmation.
  await stage(account,id,publicKey);
  return {id,name,code:comparison(account,id,publicKey)};
}
export async function inventory(account: string, signal: AbortSignal) {
  return { devices: await api.devices(account, signal), models: await api.models(account, signal) };
}
```

Implement stage and loadVerifiedKey in your backend. Bind records to authenticated account and device ID, reject overwrites, expire pending approvals, and promote the exact staged key only after the user matches both displays. Then call `await api.confirm(account, id, publicKey, signal)` with the exact staged key. Fail closed and revoke on missing receipt. Delete that pin on revoke. Never take a key from live relay inventory. The desktop user must approve the displayed account, select models and enable sharing. Refresh inventory after that. Show owned_by alongside the model and preserve the entire id, including the device and engine. Call `api.revoke(account, device.id, signal)` to disconnect the computer.

```ts
import { generation, type Generation } from "@cue/sdk";

const inference = generation({pinnedKey: loadVerifiedKey, origin: process.env.CUE_ORIGIN!, privateKey: process.env.CUE_GENERATION_PRIVATE!});
export async function* reply(account: string, job: Generation, signal: AbortSignal) {
  for await (const frame of inference.stream(account, job, signal)) {
    const text = frame.choices[0]?.delta.content;
    if (text) yield text;
  }
}
```

Supply a job such as `{model: selected.id, messages: [{role: "user", content: "Hello"}], max_tokens: selected.max_tokens}`. For a buffered result use `inference.complete(account, job, signal)`. Propagate disconnects and deadlines via AbortSignal. A partial stream can fail. Commit completion only after iteration succeeds. Never automatically replay a generation. CueError carries the HTTP status for relay failures. Validation errors and transport aborts can also propagate. Set maxResponseKiB in client options to bound total response bytes. The optional transport hook is for trusted server tests and receives signed requests.

## Private inventory

Generate a separate P-256 keypair. Pin its base64 SPKI DER public key in the desktop as CUE_INVENTORY_PUBLIC and keep the base64 PKCS8 DER private key in your platform. For an online device with labels, use openLabels(device.id, device.labels, inventoryPrivateKey, await loadVerifiedKey(account, device.id)). The returned object maps opaque private/<digest> IDs to engine/model labels. Strip the leading device UUID and slash only for label lookup. Keep the complete opaque ID for generation. Suppress unknown models and never log the labels. api.revokeAll(account, signal) removes all bindings for the account.
