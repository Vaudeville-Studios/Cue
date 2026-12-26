# Railway setup after review

Keep /cue on RoleCall for the authenticated browser handoff. Give the relay a dedicated HTTPS origin. A Railway-generated hostname works. Pick the stable name before building connected clients. Changing it requires updating the trusted origin on RoleCall and rebuilding clients.

Run bun --no-env-file scripts/stage-railway.ts with the reviewed Bun version. Only use the generated relay and cleanup subdirectories as separate Docker build contexts. Never upload the repository or all of dist. The staged Dockerfile pins Bun by digest. Refresh the digest only after reviewing the new image.

## Relay

Use one replica in an isolated project without access to private RoleCall services. Keep the Railway TLS edge in front of the service and expose no raw TCP port. Use the injected PORT. Check GET /healthz for process readiness. It contains no device data and does not verify model connectivity. Mount persistent storage at /data and verify that the unprivileged bun user can write it. If permissions fail, fix volume ownership before starting the service. The entrypoint adjusts volume ownership and mode before dropping privileges with setpriv. The runtime refuses UID 0.

A fresh relay with an operations key starts with pairing and generation disabled. Persisted settings take precedence on restart. Use the authenticated operator status action to confirm the state. After the isolation checks, enable pairing and generation explicitly through the signed configure action. A 200 response from /healthz alone does not enable traffic.

Set CUE_ORIGIN to the HTTPS origin matching RAILWAY_PUBLIC_DOMAIN, without a trailing slash. Set the public pins CUE_MANAGEMENT_PUBLIC, CUE_GENERATION_PUBLIC and CUE_OPERATIONS_PUBLIC. Optional CUE_POLICY must preserve private mode. Supply no private keys, Supabase credentials or cleanup token. Use the same origin for ROLECALL_BRIDGE_URL on RoleCall and BRIDGE_URL in the desktop build.

Verify actual ingress, private network isolation, egress restrictions, metadata retention, WebSocket reconnects, HTTPS streaming and volume persistence before enabling pairing. This container does not implement the dedicated host Caddy or systemd policies. If the environment cannot enforce the required isolation, use a dedicated host. Confirm revocation survives restart. Avoid overlapping relay processes because active sessions are in memory.

## Cleanup

Run the cleanup package separately as a scheduled job with no inbound domain. Set CUE_PAIRING_ORIGIN to the trusted RoleCall HTTPS origin and CUE_CLEANUP_SECRET to an independent secret shared only with the RoleCall cleanup handler. Do not reuse the general cron credential. The job sends one authenticated POST, refuses redirects and exits unsuccessfully on a missing or inconsistent receipt. The generated cleanup railway.json runs every 15 minutes with no restart loop. Change the interval in scripts/stage-railway.ts based on backlog. Deploy only after the receiving endpoint exists. Monitor failures, oldest pending timestamp and queue depth. The RoleCall handler defaults to a 45-second work budget under the 60-second job timeout. Increase frequency as volume grows. Check RoleCall docs/cue.md for database and signing prerequisites.

## Desktop revocation notifications

Deploy the RoleCall receiver first. Set a separate matching CUE_REVOCATION_SECRET on RoleCall and the relay, and set CUE_PAIRING_ORIGIN on the relay to the RoleCall HTTPS origin. Keep the scheduled cleanup service enabled for retries. See [desktop revocation](../docs/PROTOCOL.md#desktop-revocation).
