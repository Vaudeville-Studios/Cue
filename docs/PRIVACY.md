# RoleCall private relay

RoleCall applies a shared Sentry filter across the app. Replay, default personal data, log capture and breadcrumbs are disabled. Inspect actual telemetry, proxy and hosting logs before release.

## Data map

| Boundary | What crosses it | Where it stays |
|---|---|---|
| Desktop to local engine | Selected real model, assembled prompt, sampling options, local engine credential | Engine may log or forward data. Verify the engine and its settings. |
| Desktop to relay | Random device ID, derived Studio name, desktop public key during pairing, version, bearer, model routes, encrypted model labels, optional computer name and events | RAM for pending approvals, sessions and inventory. SQLite keeps bindings, token digests, replay nonces, quotas and safety state. |
| RoleCall to relay | Account pseudonym, signed action, device ID, routing ID, limits, sampler settings and encrypted message bodies | Relay observes time, size, traffic patterns and connection addresses. No prompt history or raw model labels in relay storage. |
| RoleCall application | Real account and chat, verified public key, decrypted labels, prompts and replies | Existing chat storage, server-only device pins, security notification and usage records. The usage model is local. Chat configuration still needs an opaque route. |
| Operations | Aggregate counts and safety settings | The platform audits the operator and operation. The safety API omits prompts, keys, inventory and account lists. |

A copy of a new private relay database contains stable pseudonyms, device relationships, digests and some activity metadata. They can be correlated. It does not include RoleCall's account secret, private signing keys, chat database, desktop private keys or plaintext model names. Control of a running relay has different consequences. It can deny service, conceal a disconnect, observe metadata or misrepresent presence. Verify the comparison code on both screens. A compromised platform worker or local engine can still see plaintext.

## Retention and recovery

- Keep privateMode true. Use a new empty relay database for this revision. Do not copy old device rows, app credentials, replay databases, quota tables or snapshots into the deployment. Pause old relays, revoke preview bindings, retire old backups in accordance with the operator's retention policy and pair again.
- Pending codes expire after the configured pairing window. Quotas roll over by minute. Expired replay and counter rows are swept by subsequent requests. No historical request transcript is required. Live session history clears on exit.
- A disabled or lost device needs revocation. Platform deletion removes its pins and queues only relay aliases and device UUIDs for retry until acknowledged. The authenticated cleanup job also clears expired unconfirmed pins and reconciles confirmed pins with the relay in batches. A failed or unscheduled cleanup can leave stale rows. Offline alone must never cause removal.
- Operational policy targets are at most seven days for operational logs and thirty days for security events, subject to the operator's obligations. Configure and verify these at the actual sinks. Existing RoleCall account, billing and chat retention policies are independent. Database deletion does not guarantee physical erasure from backups.
- Keep request logs, query capture, session replay, crash-body attachments, APM body sampling and debug tracing off for pairing and inference. Strip cookies at ingress. Never send raw errors to Discord. Verify redaction with synthetic markers at every hop. Alert on counts and service state only. Follow [OWASP logging guidance](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html).

## Deployment isolation

Use a dedicated relay host or network namespace, separate from RoleCall and all privileged services. Keep only public pins on the relay. Never mount a container runtime socket, source credentials, home directories, platform environment files or RoleCall data. Keep administrative services off its loopback interface. Restrict the relay's network egress independently at the host or network layer. Permit the TLS proxy to reach only the relay port. Do not expose the loopback listener directly.

The files under deploy/ are unexecuted examples for a dedicated Linux host. Install only the relay runtime and frozen production dependencies in a read-only /opt/cue. The unit expects Bun at /usr/local/bin/bun and the public settings file at /etc/cue/relay.env. Keep the default port 8743 or coordinate both files. Caddy needs CUE_HOST set to the relay hostname. Supply trusted certificates, enforce request size, bandwidth and connection policies at ingress and verify streaming. systemd IP restrictions depend on host support and allow loopback. Verify enforcement independently. Do not colocate unrelated services. No infrastructure was provisioned by this change.

Before public use test isolated signing identities, account deletion, revocation during streaming, backup recovery, blocked builds, failed cleanup, issuer rollover, private logging and certificate failure. See [.github/SECURITY.md](../.github/SECURITY.md) and [docs/PREFLIGHT.md](PREFLIGHT.md).

An optional account accent color passes through the relay during pairing. Cue stores the six-digit color locally with the approved pairing and drops it on disconnect.
