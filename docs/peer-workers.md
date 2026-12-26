# Remote inference workers and Cue

This comparison covers documented peer controls and a source review of Cue's hosted private mode. It does not establish the settings or behavior of any live deployment. Cue users need to reach one approved desktop through their platform account. Only the relay needs a public endpoint.

## Hive and the role of the proxy

[VakeDomen/HiveCore](https://github.com/VakeDomen/HiveCore) and [HiveNode](https://github.com/VakeDomen/HiveNode) match the description of a central Hive proxy with Ollama workers. HiveNode polls for work using a key and sends requests to its configured backend. HiveCore documents an administrator bearer and optional client authentication. A worker credential alone says nothing about which clients may submit jobs.

Cue checks permission twice. The [gateway](../src/relay/gateway.ts) authenticates platform calls and scopes routing to an account. The [desktop verifier](../src/desktop/job-authorization.ts) checks the platform signature against the paired account and compares the signed request, including the device prefix, with the proposed job. [Authority](../src/shared/authority.ts) records nonces to reject replays. Keep management, generation and operations signing keys separate and give the relay only public keys. Keep [private mode](../src/relay/policy.ts) enabled to exclude app bearers.

## LocalAI and worker approval

[LocalAI distributed mode](https://localai.io/docs/administration/distributed-mode/) carries control and gRPC traffic over a worker-initiated WebSocket. For a token-based cluster, set a registration token, enable `--registration-require-auth` and leave automatic node approval off. Registration and approval serve different purposes.

Cue uses an outbound socket for a smaller set of operations. [Enrollment](PROTOCOL.md#enrollment) requires an account claim and local approval. Compare the verification code on both screens before confirming the device key. The [desktop](../src/desktop/desktop.ts) starts paused and the [session](../src/desktop/connection.ts) accepts only selected models. Pairing alone does not share a model. Keep cluster administration, file transfer and local controls off this connection.

## AI Horde and workload limits

The [AI Horde worker template](https://github.com/Haidra-Org/AI-Horde-Worker/blob/main/bridgeData_template.yaml) identifies the worker owner by API key and lets the operator prioritize users and limit parallel work. Its KoboldAI settings bound prompt and output tokens. Priority controls scheduling. Cue needs account isolation even when the worker has spare capacity.

Cue's [relay](../src/relay/relay.ts) and [desktop session](../src/desktop/connection.ts) cap outstanding work, elapsed time and bytes. The desktop also checks requested output tokens. Request KiB cannot predict prompt tokens. Check the engine's context window separately. For a PC that should handle one request at a time without a backlog, set parallel to 1 and queued to 0 in the [model controls](../.github/CONTRIBUTING.md#changing-limits). Apply connection and bandwidth limits at the public proxy as well.

## Unsloth Studio and exposed listeners

[Unsloth's security guide](https://unsloth.ai/blog/security) describes HTTPS access through Cloudflared with `unsloth studio --secure`. It warns that an existing all-interface listener remains reachable and recommends `--disable-tools` when exposing Studio.

Cue needs no tunnel to Studio. Bind the engine to loopback, verify the configured port belongs to the intended server and disable unnecessary tools and remote forwarding. The [engine adapter](../src/desktop/engine.ts) uses [direct loopback HTTP](../src/desktop/loopback.ts) for model discovery and chat. That limits Cue's destination. It cannot authenticate the process listening there or constrain where that process sends prompts. Review [local engine trust](../.github/SECURITY.md#local-engine-trust) before enabling a profile.
