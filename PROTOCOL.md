# Cue v1

Use HTTPS and WSS. Requests require Authorization with a Bearer token. The service accepts server clients without an Origin header. Keep credentials out of browser code. The relay never accepts an engine URL or user-supplied forwarding headers.

## Enrollment

The desktop generates a random 256-bit token and uses it as its bearer. The relay stores the SHA-256 digest. This is a possession credential. The flow borrows the code and polling concept from [RFC 8628](https://www.rfc-editor.org/rfc/rfc8628), adds desktop confirmation and does not implement OAuth.

| Request | Caller | Contract |
| --- | --- | --- |
| POST /pair | New desktop | Send name. Returns platform and 12 uppercase hex characters in code. Valid for five minutes. |
| POST /claim | Platform | Send code. Claims it once and binds the authenticated account. Returns name. |
| GET /pending | Desktop | Poll every two seconds. Returns platform and account, initially null for account. |
| POST /approve | Desktop | After local approval send both platform and account unchanged. Returns device id. |
| GET /binding | Desktop | Returns bound boolean. A negative response stops reconnect attempts. |
| GET /connect | Desktop | WebSocket upgrade using approved desktop bearer. |
| GET /devices | Platform | Lists id, name and online for this account. |
| POST /api-key | Desktop | Returns api, replacing any existing app key and stopping the active job. |
| DELETE /device | Platform or desktop | Platform supplies X-Device from its inventory. Desktop revokes itself. Returns revoked true. |

Platform requests use the server-only PLATFORM_KEY and X-Account derived from an authenticated session. Only a trusted application backend may hold this key. App keys have inference access to one device.

## Inference

GET /v1/models returns an OpenAI list with id, owned_by computer name and max_tokens output cap. Treat the complete id as opaque. POST /v1/chat/completions accepts the platform or app bearer. Example body

```json
{"model":"<id from inventory>","messages":[{"role":"user","content":"Say hello"}],"stream":true,"max_tokens":128,"temperature":0.7}
```

See protocol.ts for the allowlist. Text only, system/user/assistant, 1 to 512 messages, 512 KiB request, 1024 default output tokens, 8192 hard cap, one job per device, 120 seconds. The engine owns context limits. Unknown options fail. Output is a chat completion or SSE data records with delta content, finish reason, optional usage and [DONE]. Require [DONE] for stream success. Abort HTTP to cancel. Never automatically retry interrupted jobs.

## Transport

WebSocket JSON starts with hello (v=1, session UUID, platform, account). Desktop verifies identity and returns inventory of approved engine/model strings and max_tokens once per session. New inventory requires a new connection. All later messages carry session. Each generation has a fresh id UUID and absolute deadline in Unix milliseconds. Keep clocks synchronized.

Gateway sends generate_text with body and the device prefix removed. Desktop independently validates it and sends ack, then delta with text. Wait for next after each delta. Finish with done including reason and optional usage, or error with a bounded code. Gateway sends cancel on abort or timeout. WebSocket ping/pong detects stale connections. Replacement terminates prior work. IDs are remembered within each connection. A fresh connection never resumes a job.

Discovery probes /v1/models and generation uses /v1/chat/completions on 127.0.0.1 ports 1234 and 11434. See [LM Studio](https://lmstudio.ai/docs/developer/openai-compat) and [Ollama](https://docs.ollama.com/api/openai-compatibility). A listed model may lack streaming chat support. Cue always streams internally.
