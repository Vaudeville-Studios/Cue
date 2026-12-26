# Astra research on distributed inference and GPU hosts

Cue routes a text request to one paired desktop and one selected model. The closest comparisons concern who can enroll a machine, who can request work, who sees the data and how much work can run. This review compares published guidance with Cue source. It does not establish the configuration or isolation of a running service.

## GPUStack

GPUStack uses a [worker token to join a server](https://docs.gpustack.ai/latest/quickstart/). Its [2.0 API key controls](https://docs.gpustack.ai/2.0/user-guide/api-key-management/) allow an expiration and an explicit list of models per key.

Cue separates desktop enrollment in [src/relay/gateway.ts](../src/relay/gateway.ts) from signed platform jobs in [src/desktop/job-authorization.ts](../src/desktop/job-authorization.ts). The desktop checks the approved model list again in [src/desktop/connection.ts](../src/desktop/connection.ts). That list applies to the device. A separate interoperability app key covers future selections too and remains valid until replaced or revoked.

Keep `privateMode` enabled for RoleCall. This disables app keys. If another deployment needs individual client grants, device sharing alone cannot enforce per-key expiry or model restrictions. See [app key scope](../.github/CONTRIBUTING.md#integrating-another-site).

## Petals

[Petals](https://github.com/bigscience-workshop/petals) warns that public swarm participants help process inputs. Its [private swarm guide](https://github.com/bigscience-workshop/petals/wiki/Launch-your-own-swarm) directs servers and clients to operator-selected bootstrap peers. Participants still need to trust one another.

Cue has no swarm. For hosted native chat, compare all four verification groups before approving the desktop. [The pairing contract](PROTOCOL.md#verified-native-chat) binds the account and device to its public key. [src/desktop/sealed.ts](../src/desktop/sealed.ts) opens prompts and encrypts response events. [src/desktop/private-inventory.ts](../src/desktop/private-inventory.ts) hides model labels from the relay in private mode. The platform and engine handle plaintext, and the relay can observe traffic timing and size. Verify engine logging and cloud forwarding separately.

## Exo

[Exo's README](https://github.com/exo-explore/exo/blob/main/README.md) describes local discovery, matching cluster names and builds, and explicit opt-in for models requiring remote code. A cluster name groups machines. It is insufficient evidence of account authorization.

Cue uses local approval in [src/desktop/desktop.ts](../src/desktop/desktop.ts) and account checks in [src/relay/gateway.ts](../src/relay/gateway.ts). Its [chat schema](../sdk/src/schema.ts) accepts text and generation options and has no remote code setting. [src/desktop/engine.ts](../src/desktop/engine.ts) fixes the engine destination to loopback. Keep only trusted profiles enabled, verify the process listening on each port and review model loading policy inside the engine. Cue cannot attest to that process or sandbox model code.

## Nosana

Nosana accepts [container jobs](https://learn.nosana.com/deployments/jobs/) with images, commands and mounts. [Deployment controls](https://learn.nosana.com/deployments/intro.html) set replicas and execution time. [Confidential jobs](https://learn.nosana.com/deployments/jobs/job-definition/confidential.html) provide private delivery for job data that would otherwise be public.

Cue's native encryption addresses relay visibility. The desktop accepts no container specification or shell command. Its comparable resource controls are concurrent requests, queue slots and deadlines in [src/desktop/connection.ts](../src/desktop/connection.ts), plus account job quotas in [src/relay/gateway.ts](../src/relay/gateway.ts).

For a desktop intended to serve one request at a time with no backlog, print the [relay policy](../src/relay/policy.ts) with `bun src/relay/policy.ts`. Preserve the full limits object, set `limits.parallel` to 1 and `limits.queued` to 0, then supply the JSON through `CUE_POLICY` on restart. Set matching desktop limits. These settings bound admission. GPU memory, process isolation and how quickly generation stops after cancellation depend on the engine and host. See [Cue's security boundaries](../.github/SECURITY.md#boundaries).
