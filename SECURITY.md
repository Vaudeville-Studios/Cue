# Security and privacy

Report issues privately to the maintainer or use private vulnerability reporting when enabled. Include version, OS and a synthetic reproduction. Exclude tokens, codes, identifiers and chat text.

## Boundaries

The local control listener uses 127.0.0.1:37641. POST requires the expected host, matching origin and random per-launch capability delivered by URL fragment and held in tab session storage. Local malware, browser extensions or tools with access to process commands or tab storage could obtain this capability. The remote socket exposes no control routes. Local engines are trusted. A process on their ports could see prompts. Check cloud execution and disable it in the engine if required.

Desktop credentials use Bun.secrets. The platform authenticates accounts. Compromise of its platform key allows impersonation across that platform. Isolate deployments and rotate by replacing the secret on both servers. Device rotation requires revocation and pairing again. Replace exposed app keys locally. Revocation deletes the binding and invalidates its keys. Restoring stale backups can restore revoked bindings. Invalidate bindings before resuming service from old snapshots.

The relay sees prompts and replies. RoleCall continues to assemble and store conversations. This is not end-to-end encryption. Cue keeps only recent durations and outcomes in memory. Avoid logging authorization, bodies, streams and control URLs. Restrict filesystem access to the database and secrets.

Controls include 8 devices per account, 512 pending enrollments, 512 live sockets, 6 claim attempts, 30 generations and 120 authenticated HTTP requests per account per minute. Limits are per process with a separate global budget. Counters reset on restart. Apply proxy-level connection, bandwidth and abuse controls. Application byte caps do not guarantee bounded transport memory. Aborting a request cannot guarantee immediate GPU shutdown.

## Evidence and release gates

Tests use ephemeral servers, temporary databases, injected credentials and synthetic engine replies. They cover vault failure, isolation, request bounds, streaming and nonstreaming, key replacement, cancellation, revocation, restart and replay within a session. Chrome smoke checks exercised tab refresh, sharing, pause and revocation. A combined smoke run used RoleCall's account route, Local Models panel, OpenAI adapter and inference engine with simulated identity, storage, HTTPS origin mapping and inference on one computer.

Verify Windows installation, credential persistence, engine compatibility, GPU execution, phone connectivity over public TLS and production job cancellation before release. No tray, auto-start, automatic updates, image jobs or direct connections are provided yet.

Complete an independent security assessment, verify the hosted proxy and account boundaries, sign releases with protected keys and verify updates before installation. Publish corresponding source with releases and provide a source link to users of modified network deployments under the [AGPL terms](https://www.gnu.org/licenses/agpl-3.0.html). Review dependencies and runtime licenses with each release.
