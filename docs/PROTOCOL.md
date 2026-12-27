# Cue v1

Use HTTPS and WSS. Desktop and external app clients use bearer credentials. Platform requests require signatures. The service accepts server clients without an Origin header. Keep credentials out of browser code. The relay never accepts an engine URL or user-supplied forwarding headers.

## Enrollment

An optional browser handoff uses the configured platform origin plus `/cue#<code>`. The platform reads and clears the fragment, displays the code and waits for a click before claiming. Manual code entry uses the same claim route.

The desktop generates a random 256-bit token and uses it as its bearer. The relay stores the SHA-256 digest. This is a possession credential. The flow borrows the code and polling concept from [RFC 8628](https://www.rfc-editor.org/rfc/rfc8628), adds desktop confirmation and does not implement OAuth.

| Request | Caller | Contract |
| --- | --- | --- |
| POST /pair | New desktop | Send name and a desktop-generated UUID in id and a P-256 SPKI PEM in publicKey. Returns platform and 12 uppercase hex characters in code. The minutes field gives the configured lifetime. |
| POST /claim | Platform | Send code. Reserves it once for the authenticated account. Returns name, publicKey and reserved device id. The ID becomes active only upon approval. |
| GET /pending | Desktop | Poll every two seconds. Returns platform and account, initially null for account. |
| POST /confirm | Platform | After matching the staged comparison, sign {id, publicKey} for this account. Returns {id, confirmed:true}. No device yet. |
| POST /approve | Desktop | Only after confirmed:true from /pending and independent local approval send both platform and account unchanged. Returns device id. |
| GET /binding | Desktop | Returns bound boolean. A negative response stops reconnect attempts. |
| GET /connect | Desktop | WebSocket upgrade using approved desktop bearer. |
| GET /devices | Platform | Lists id, name and online for this account. |
| POST /renew | Desktop | Send digest of the staged successor bearer under the current bearer. On renewed true commit it locally. After an interruption check /binding with the staged bearer first. |
| POST /api-key | Desktop | Send digest, the hex SHA-256 of the desktop-generated app key, or null to disable. Returns rotated true and stops active jobs. |
| DELETE /device | Platform or desktop | Platform supplies X-Device from its inventory. Desktop revokes itself. Returns revoked true. |

Platform services derive X-Account from the authenticated user. The generation signer covers POST /v1/chat/completions only. Management signs account operations and model discovery. Use distinct Ed25519 keys per role and deployment.

Set X-Cue-Issued to decimal Unix seconds and X-Cue-Nonce to a fresh random UUID. Sign the UTF-8 encoding of the following compact JSON array using JSON.stringify. Use a string timestamp, null for an absent X-Device and lowercase hex SHA-256 of the exact UTF-8 body, empty for no body.

```text
["cue-v1",origin,method,path,account,deviceOrNull,issued,nonce,bodyDigest]
```

Send Authorization as Cue followed by one space and the unpadded base64url signature. Use uppercase methods and exact paths without query parameters. The origin must match CUE_ORIGIN. Synchronize clocks. A desktop may hold a request in its bounded queue for up to three seconds until its signed timestamp arrives. The wait counts toward the generation timeout. The desktop still verifies the timestamp, signature, account, device, body and replay state before acknowledgement. The relay rejects future, expired and previously accepted signatures. For rotation accept both public keys as a comma-separated list before switching the private signer. Keep management and inference pins disjoint. This replaces the earlier shared platform bearer and requires coordinated upgrades. App keys have inference access to one device.

## Inference

Cue accepts text generation only. Image generation, media inputs and ComfyUI workflows are outside the protocol.

GET /v1/models returns an OpenAI list with id, owned_by computer name and max_tokens output cap. Treat the complete id as opaque. POST /v1/chat/completions accepts the signed platform request or app bearer. Example body

```json
{"model":"<id from inventory>","messages":[{"role":"user","content":"Say hello"}],"stream":true,"max_tokens":128,"temperature":0.7}
```

See src/shared/protocol.ts for the allowlist. Text only, system/user/assistant, one or more messages. An omitted max_tokens uses defaultOutput in src/shared/limits.ts. Positive explicit output requests must fit the desktop token setting. The negotiated request budget bounds message size and count in aggregate. The engine owns context limits. Unknown options fail. Output is a chat completion or SSE data records with delta content, finish reason, optional usage and [DONE]. Require [DONE] for stream success. Abort HTTP to cancel. Never automatically retry interrupted jobs.

## Transport

Relays configured with an operations key start paused when there is no stored operator state. Signed configure actions enable pairing and generation independently. A relay without operator controls retains the standalone startup behavior.

WebSocket JSON starts with hello (v=1, session UUID, platform, account). The relay announces its limits. Desktop verifies identity and returns inventory of approved engine/model strings and max_tokens and negotiated limits once per session. Both sides enforce their own ceilings. The limits object contains seconds, parallel, queued, requestKiB, responseKiB and maxModels. Each in-flight request has independent flow control and cancellation. New inventory requires a new connection. All later messages carry session. Each generation has a fresh id UUID and absolute deadline in Unix milliseconds. Keep clocks synchronized.

Gateway sends generate_text with body and the device prefix removed. Hosted builds require proof. A platform proof contains issued, nonce, signature (full Authorization header) and raw (original UTF-8 request string). The desktop verifies against its pinned public key, origin, approved account and persisted nonce history. It validates the signed chat and compares every field with the proposed local request after restoring the locally assigned UUID prefix. A separate app proof carries app, the device-specific bearer, checked against a digest in the vault. This mode trusts the relay with the bearer whenever the app connects. The desktop independently validates inputs and sends ack, then delta with text. Wait for next after each delta. Finish with done including reason and optional usage, or error with a bounded code. Gateway sends cancel on abort or timeout. WebSocket ping/pong detects stale connections. Replacement terminates prior work. IDs are remembered within each connection. A fresh connection never resumes a job.

Discovery probes /v1/models. The discovery worker accepts a status string or KoboldCpp?s nested `{"value":"loaded"}` format and returns only the string to the desktop. The desktop chooses /v1/chat/completions for Chat (the default) or /v1/completions for Text per model on 127.0.0.1 at the port set by the desktop user. Ports 1234 and 11434 are suggestions only. Nothing is scanned until configured. engines/*.json defines opt-in profiles. Additional instances use engine@alias. Local Bearer keys, addresses and profile settings stay off the relay. Each profile requires a distinct port. See [LM Studio](https://lmstudio.ai/docs/developer/openai-compat) and [Ollama](https://docs.ollama.com/api/openai-compatibility). The platform request remains a structured conversation in both modes. For Text, the desktop renders an ordered transcript with System, User and Assistant prefixes. A final assistant message is a continuation prefix. By default the desktop requests stops at newline-prefixed role boundaries and filters them across stream chunks. It reads choices[0].text from the completion stream. A listed model may lack support for the chosen endpoint. There is no automatic retry with a different format. Cue always streams internally.

## Verified native chat

1. Generate a fresh P-256 keypair on the desktop for each pairing. Keep the private key in the OS vault. Stage the exact returned publicKey string under the authenticated account and device ID. Compute SHA-256 over UTF-8 JSON.stringify(["cue-pin-v1",account,id,publicKey]). Display the first 16 uppercase hex characters in groups of four on both screens. Require explicit confirmation before accepting the pin. Reject mismatches, expired claims and key overwrites. Remove the pin on revoke.
2. For each chat create a fresh 32-byte random reply key. Encode {messages,reply} with reply in lowercase hex as UTF-8 JSON. Encrypt for the verified device using JOSE compact JWE, ECDH-ES and A256GCM. Replace messages with a single user message whose content is cue-jwe: followed by the JWE. Set stream true and stream_options.include_usage false. Sign the resulting wire body. Account-scoped verified key lookup is mandatory. No plaintext retry.
3. Each delta content carries a compact JWE using dir and A256GCM with the reply key. Require contiguous zero-based sequence and exactly one of text or end. End carries reason and optional usage. Require the terminal record, matching finish reason and [DONE] before committing success. Buffer on the caller for non-streaming use. Ciphertext and SSE framing count against wire budgets.
4. Hosted native jobs require encryption. Explicitly enabled third-party app keys use ordinary OpenAI messages visible to the relay. HTTP loopback fixtures may exercise plaintext. Revocation ends active work. Restart does not replay it.

## Private deployment contract

Private mode is the default. X-Account must be a 64-digit lowercase hex account pseudonym. The RoleCall adapter uses HMAC-SHA256 over cue-v1/account/ plus the authenticated ID under a separate platform secret. The relay alias is Studio plus the first eight upper-case device ID characters. During sharing, an optional computer name travels only inside the encrypted labels payload. Chat-only computers retain the route-to-label map or `{nickname, models}`. A computer sharing text completions sends `{models, textRoutes, nickname?}` inside encrypted labels. The textRoutes list contains only keys in models. The private routing input for Text is the UTF-8 string text followed by a zero byte and the model name. Chat keeps the original input. Switching modes requires a new selection. Upgrade platform readers before enabling Text. The SDK openInventory returns both fields and openLabels returns only the model map. Never use the name as an identifier. Pair, approve and WebSocket upgrade send X-Cue-Version. Version blocks are operational compatibility controls, not client attestation. Private mode disables /api-key and app jobs.

The desktop and platform use P-256 ECDH between the paired device identity and the pinned inventory key. HKDF-SHA256 uses the device ID as salt and separate cue-v1/routes and cue-v1/labels info values with 32-byte outputs. Local IDs become private/ plus the HMAC-SHA256 hex digest of the original ID with the routes key. The inventory includes labels, a compact dir/A256GCM JWE of the route-to-name map. Only the platform opens it using the confirmed desktop key. GET /devices exposes the encrypted map for online devices. Drop names on failure. Text generation still requires a verified signature, model grant and the encrypted job described above.

Management POST /devices accepts {"revokeAll":true}. POST /bindings accepts an array of relay_alias and device_id objects and returns matching presence booleans for cleanup. POST /safety requires the separate operations signature. Supported actions are defined in src/relay/safety.ts. Disabling generation closes sockets. Disconnect deletes bindings. Blocked accounts and safety settings persist in the relay database.

The signed /claim body may include an optional accent, a # followed by six hexadecimal digits. The relay stores this only on the pending request and includes it in /pending for clients requesting X-Cue-Accent: hex. A confirmed desktop stores the color with its local pairing. It has no effect on identity, authorization, or model selection.

Enrollment requests use fixed-length JSON up to 4096 bytes. /pair requires twoPhase:true. /pending always includes confirmed and withholds accent until confirmation. Each 4-character verification group is displayed as RGB565, with the high five bits red, middle six green and low five blue, scaled to the nearest 8-bit channel. Compare exact text with Show codes.

## Request budgets

POST bodies must be fixed-length application/json in strict UTF-8 without content encoding. The relay caps ordinary management requests at 4 KiB, /bindings at 64 KiB, /safety at 128 KiB and chat at the configured request limit. The server body ceiling also applies. A relay body has ten seconds to finish. Cue accepts management replies up to 4 KiB. Invalid content, unsupported media and excess load produce errors instead of pending offers. After a 429, wait before retrying. Finish or cancel earlier requests first. Never retry approval automatically.

## Generation settings

The optional profiles field inside the encrypted job carries only the selected mode and its enabled sampler values. RoleCall resolves the mode from the private inventory. Cue checks it against the shared route and validates values with src/desktop/samplers.ts. An absent profile keeps legacy scene settings. An empty profile uses engine defaults except for the bounded output length and default Text stops. Explicit stops replace those request stops. Local Text role filtering remains active. Install a compatible desktop before sending profiles because older builds reject unknown encrypted fields.

A verified response can include a terminal encrypted failure frame with sequence and failure containing mode and reason. Reason is an HTTP status or a predefined category. RoleCall rejects other fields. The relay still receives the generic engine_failed event. Engine bodies and local ports are never included in failure frames.

## Desktop revocation

After a disconnect Cue checks the binding before reconnecting. While paused it checks on status or scan at most once per minute, and before sharing. A confirmed absence clears saved pairing and sharing choices, preserving local engine profiles. A staged renewal requires both credentials to be absent. Timeouts and invalid responses do not authorize local erasure. Hidden or offline clients may only learn of revocation when reopened.

The private relay removes the binding and closes the session before notifying RoleCall. For a claimed pending offer it deletes the offer first. The notification contains only relay_alias and device_id. RoleCall confirms absence using the signed /bindings operation before removing the matching public key and disconnect queue entry. A live binding prevents deletion. A notification timeout or failure never restores access. The independent scheduled reconciliation retries missed cleanup after the confirmation window.

Set CUE_PAIRING_ORIGIN on the relay and the same dedicated CUE_REVOCATION_SECRET on the relay and RoleCall. Keep it separate from CUE_CLEANUP_SECRET and out of desktop builds. Deploy the RoleCall receiver before enabling notifications. Without this secret only scheduled reconciliation runs.
