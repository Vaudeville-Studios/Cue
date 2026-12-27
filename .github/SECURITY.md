# Cue security and privacy

[Report a security issue privately](https://github.com/Vaudeville-Studios/Cue/security/advisories/new). Include the version, operating system and steps using made-up data. Leave out pairing links, codes, keys, identifiers and chat text.

## What the Security Update changes

Starting with **0.1.3-preview**, Cue separates the code that handles incoming data from the process that has permission to act on your computer. An engine can return text. It cannot instruct Cue to launch a program. Start the model server separately, including after an upgrade from a version that remembered an automatic launch preference.

The native host is part of the trusted computing base. It still runs as the signed-in OS user. The sandbox covers specific workers. Your model server runs independently under its own permissions.

For implementation details, jump to [worker policies](#device-worker), [security operations](#security-operations-for-maintainers) or the [wire protocol](../docs/PROTOCOL.md).

## How a reply reaches your computer

In RoleCall's private mode, your computer opens an outbound connection to the relay. You don't need to open a port on your router. The relay sends requests back over that connection. Cue talks to your model on the same computer.

```text
Your browser or phone
        |  HTTPS
RoleCall servers                         Prepare and store the conversation
        |  Encrypted request and reply
Cue relay on Railway                     Routes traffic to the paired computer
        |  Same encrypted content over a connection opened by Cue
Cue on your computer                     Checks the request and decrypts it
        |  Local HTTP on 127.0.0.1
Your chosen model server                 Reads the prompt and generates a reply
```

**Who can read the conversation?** RoleCall, Cue and the selected model server handle readable text. The relay sees an account alias, device and model routing IDs, timing, sizes and some request settings. RoleCall and Cue encrypt message text, replies, model labels and your optional computer name across the relay. Your model server may keep logs or use a cloud service. Check its settings before sharing.

## What has to happen before a model can answer?

| Stage | What the system allows |
| --- | --- |
| Before pairing | Cue can scan engines you've configured locally. Requesting a code creates a temporary offer. Cue can check its status. No model is shared. |
| Compare | The signed-in account claims the code once. Both screens show a check derived from the account, device ID and public key. Compare the account and use **Show codes** for an exact match. Cancel if anything differs. |
| Confirm in RoleCall | **Codes match** records the platform's confirmation for that specific pending request. The computer still has to approve it. |
| Approve in Cue | Cue checks for the confirmation before allowing local approval. The relay checks again when it saves the pairing. The paired computer starts paused. |
| Share | You select models and start sharing. Cue accepts signed requests for those selections within the configured limits. The website cannot use this connection to change local settings or choose an arbitrary server. |

The colors help people compare the two screens. The software can require two approvals, but it cannot tell whether you actually compared the values. Only approve requests you started.

## If something looks wrong

- **Unexpected pairing request**. Cancel it. If you already approved it, choose **Disconnect and revoke**.
- **Stop new work now**. Pause sharing or quit Cue. Hiding the window keeps sharing active. A model server may take time to stop work already in progress.
- **Lost computer**. Revoke it from [Manage computers in RoleCall](https://rolecallstudios.com/cue). If revocation fails, retry when online. Pausing alone keeps the pairing.
- **After revocation**. The relay removes the device binding and closes its session. RoleCall can retain a public key until cleanup confirms removal. That key alone cannot authorize generation or decrypt requests. Pairing again requires a fresh comparison.

## Boundaries

See the [privacy and retention map](../docs/PRIVACY.md), [protocol](../docs/PROTOCOL.md) and [deployment guide](../deploy/RAILWAY.md). The following describes the design and its assumptions. Separate interoperability deployments can enable app keys that expose readable messages to the relay. RoleCall private mode disables this feature.

### Desktop controls

The desktop requests a sandboxed Electrobun window with native RPC disabled and navigation limited to the control page. Each page load supplies a fresh script and style nonce. The page can make same-origin requests. Its policy blocks outside scripts and frames, embedded plugins, form submissions and popups. These browser restrictions do not confine the native host.

The desktop build listens for local controls on 127.0.0.1:37641. Fork identifiers use an ephemeral loopback port. POST requires the expected host and a random per-launch capability delivered by URL fragment and held in webview session storage. The origin must match. When WebView2 omits Origin, Cue requires same-origin fetch metadata and the exact local page URL as the referer. Local malware or tools with access to webview storage could obtain this capability. Closing to the tray keeps the service live until pause, revocation or quit. No webview heartbeat is required. An interrupted approval can leave a provisional credential. It permits revocation and cannot start sharing or issue app keys through Cue. The remote socket exposes no control routes. Local engines are trusted. A process on their ports could see prompts. Check cloud execution and disable it in the engine if required.

### Native host restrictions

Desktop and terminal builds pin the relay origin for management and WebSocket sessions. Device HTTP calls use a direct connection and reject redirects. User-requested update downloads use GitHub and its release asset host. The pairing button opens the configured pairing page in the system browser.

Cue checks the immediate data folder and rejects linked files and redirected choices folders. Unix settings must be owned by the current user and deny group and public writes. This applies to limits, choices, the session lock and replay database including SQLite sidecars. Cue checks the packaged worker's SHA-256 digest before each launch. Windows menu code lives in the main bundle.

These application checks cannot prevent a local process from racing a path check, changing the main bundle or exercising the host's own OS permissions. They do not audit Windows ACLs. The worker policies below are enforced by the OS.

### Device worker

A dedicated restricted process must start before the desktop control page or interactive terminal opens. It validates replies for exactly seven device operations. It sees the operation name and response (including pairing codes), never the bearer header or device private key. The host checks the returned compact JSON against the original and revalidates it. If the process exits, sharing stops and Cue requires a restart.

### Relay worker

Before opening a sharing socket, Cue binds a separate restricted helper to one account, platform, set of model routes and limits. The helper enforces the session handshake, replay limit, deadlines and model grants. A reconnect requires a fresh binding check. If that check is unavailable, Cue retries the check with backoff. The host requires the same compact JSON bytes back, validates the schema again and independently checks session, identity, authorization, selected models and limits. The queue admits at most 64 waiting frames and caps total pending input at the smaller of the connection budget and 32 MiB minus the newline delimiter. A worker failure stops work. Cue never switches to an unrestricted parser.

The worker receives the outer relay message, including the account identifier and proof. In private mode the prompt remains encrypted at this stage. In configurations using app-key proofs the frame can contain the app key and plaintext. The helper never receives the device private key, local engine keys or management token from the host. The host still owns the WebSocket, parses the returned IPC data, decrypts requests and checks management receipts. Outgoing management requests use an allowlist of seven operations with shared body schemas.

### Engine workers

The desktop and terminal launch a fresh helper for each model listing and each generation. The helper must activate its OS restrictions and acknowledge readiness before Cue sends data. A missing or failed helper stops that operation. There is no in-process fallback.

A discovery worker reads the local engine's model list. A generation worker receives the messages for one job, prepares Chat messages or a Text prompt and handles UTF-8 decoding, stream framing and Text stop sequences. This data can contain private text. Cue uses separate pipes with a 32 MiB packet ceiling, a five-second startup deadline and a five-second deadline per exchange. The parent checks returned fields and enforces the selected engine, model, mode, sampling options and size limits. Workers have no command for opening a URL, changing settings, requesting a credential or running a program.

- On Windows a per-job AppContainer requests zero capabilities. The launcher limits the job to one process and 512 MiB, blocks child creation and passes only standard handles. The container has access to its own storage and resources Windows makes available to AppContainers.
- On Linux the worker requires libseccomp.so.2. It installs a synchronized syscall allowlist before acknowledging readiness. Existing pipes remain usable. The policy denies opening new files, creating sockets and launching processes.
- The macOS build applies App Sandbox to the helper with no network or personal file entitlements. It also sets the process count limit to zero. Native tests must pass before shipping.

The native host remains trusted and runs with the user's privileges. It verifies requests, decrypts messages, holds credentials, manages the UI and owns relay and engine connections. Only the host attaches the configured engine key. It allows GET /v1/models and POST /v1/chat/completions or /v1/completions on the configured IPv4 loopback port. Worker isolation cannot protect against a compromised host, replacement of installed files or a malicious model server. Users start engines separately. Cue has no engine launcher. macOS workers can use their app container, which can persist between invocations.

The native test uses a separate probe with the same restrictions to check a private file read, an outside write, a child launch and a network attempt. CI also runs the packaged helper on synthetic data. These checks cover specific operations and do not establish complete system isolation.

### Local storage and startup

Desktop credentials use Bun.secrets. Cue stores a separate versioned file containing model IDs and generation limits under the application data directory. A pairing-specific digest names the file. Each save uses a fresh AES-GCM key in the system vault. An interrupted save can require reselection. Replacing the file alone with an older copy fails authentication. This does not protect against account takeover or restoration of both vault and file. Local revocation removes it. Corrupt or missing settings never grant access. A local Windows sign-in toggle manages only Cue's user Run value and refuses conflicting installations. Sign-in is off by default. Older engine startup preferences are discarded.

### Pairing links and signing keys

Only a local pairing action can open the compiled pairing origin. The five-minute code travels in the URL fragment. Treat it as sensitive because browser history, extensions or page scripts could observe it before the page clears it. The user must still confirm the code in the browser and approve the account locally.

RoleCall signs management and generation separately. The relay stores public verification keys and records accepted nonces in SQLite until expiry. A compromised signer can still act across accounts within its role. Keep signing services isolated and rotate their keys with the gateway. Hosted desktops require the pinned generation public key and verify signed jobs independently, with a persistent local replay database. A compromised relay can still withhold revocation, spoof inventory, suppress output or observe metadata. An optional external OpenAI client exposes its bearer to the relay on use. Disable app access locally when unused. Replacing the generation signer also requires a desktop rebuild. Only explicit local development fixtures can omit the verifier. The device bearer rotates on Start sharing. To replace the encryption identity, revoke and pair again. Overlap signer pins during rollout. Retire old pins with a new build. Replace exposed app keys locally. Revocation deletes the binding and invalidates its keys. Restoring stale backups can restore revoked bindings. Invalidate bindings before resuming service from old snapshots.

### Message privacy and quotas

Native requests encrypt message text and response events between RoleCall servers and the desktop after verification. The relay sees pseudonyms, opaque routes, parameters, lengths, timing and any outer usage metadata. App-key mode exposes plaintext to the relay. RoleCall still assembles and stores conversations. The desktop keeps engine labels, session timestamps, waits, outcomes, durations and rates in memory. Avoid logging authorization, bodies, streams and control URLs. Restrict filesystem access to the database and secrets.

See [local and operator limits](CONTRIBUTING.md#changing-limits). HTTP, claim and job counters use SQLite fixed minute windows. Socket frame counters last for the current connection and minute. Pending enrollments are memory-only. Apply proxy-level connection, bandwidth and abuse controls. Application byte caps do not guarantee bounded transport memory. Aborting a request cannot guarantee immediate GPU shutdown.

## Evidence and release gates

Tests use ephemeral servers, temporary databases, injected credentials and synthetic engine replies. They cover vault failure, isolation, request bounds, streaming and nonstreaming, key replacement, cancellation, revocation, restart and replay within a session. Chrome smoke checks exercised tab refresh, sharing, pause and revocation. A combined smoke run used RoleCall's account route, Local Models panel, OpenAI adapter and inference engine with simulated identity, storage, HTTPS origin mapping and inference on one computer.

Verify Windows installation, credential persistence, engine compatibility, GPU execution, phone connectivity over public TLS and production job cancellation before release. Test native tray restoration, window focus, fallback without a tray, and shutdown on each release platform. The headless shell tests simulate native events. Windows startup has been exercised with a simulated adapter. Verify it on an installed build before release. Automatic updates and direct connections are not provided yet. Cue supports text only. Image generation and ComfyUI workflows are excluded.

Complete an independent security assessment, verify the hosted proxy and account boundaries, sign releases with protected keys and verify updates before installation. Publish corresponding source with releases and provide a source link to users of modified network deployments under the [AGPL terms](https://www.gnu.org/licenses/agpl-3.0.html). Review dependencies and runtime licenses with each release.

## Local engine trust

The Electrobun window requests sandbox mode. The native host runs with user privileges and starts restricted workers. This is not an OS sandbox for Cue or the model server. Desktop and terminal use separate fixed credential entries for engine settings and pairing. On Windows, the optional sign-in control reads and updates Cue's named Run value directly. It refuses to change an entry that points to a different installation. Only the desktop control surface can set a port or key while paused. Model requests use literal IPv4 loopback, fixed API paths and no redirects. Engine traffic uses a direct HTTP connection. A disposable proxy test on Windows with Bun 1.4.2 found that default fetch could proxy localhost even with a literal loopback address. Keep the proxy and redirect regression when changing transports. The model filter omits explicit remote_host and remote_model entries, :cloud and -cloud suffixes, and known non-chat types. Unmarked aliases can still route remotely. A local process that takes over a configured port could receive requests and its configured key. Use engine-specific low-privilege credentials, verify the server and disable unused profiles. Never use a cloud provider secret as the local server key. The relay cannot certify local-only inference.

## Recovering a relay from backup

1. Stop the relay and block ingress. Keep the original SQLite file, WAL and journal together in restricted offline storage. Never resume service directly on a restored device table.
2. When device state may be stale, start with a new empty relay data directory. Keep the public listener disabled. Invalidate platform pins for that deployment, including pending confirmations. Replace signing credentials and desktop pins if compromise is suspected.
3. Wait out the configured signature validity interval before reopening traffic. Verify empty inventories and rejection of old device and app credentials using disposable fixtures. Re-pair computers using new codes and fresh key comparisons. Never import old authorization rows.
4. If revocation fails while the platform or relay is down, pause or quit Cue locally. Retry revoke when online. After a lost device, revoke from the platform. After a lost app key, disable app access on the desktop. A missing local digest alone cannot confirm remote removal.

## SSH and terminal sessions

Read the [terminal operator guide](../docs/terminal.md) before leaving a shared computer unattended. The CLI requires a local interactive terminal and never opens the desktop web listener. The same operating-system account controls both the terminal and its secrets. Treat SSH access, terminal recording and multiplexer attachment as access to that computer. Keep the account private. A detached session can keep sharing until someone pauses it or revokes the device. A terminated session starts no replacement process.

## Approval records and older devices

A claim is ephemeral. Only the authenticated management service can confirm the same pending account, ID and key. Cue polls for that receipt before accepting a separate local approval. The relay checks again at commit. Users must still compare the values. A click cannot prove visual inspection. Prior device records lack approval provenance and are restricted to removal. Never roll back to a relay that ignores this restriction.

## Relay overload behavior

New pairing, desktop management, platform calls, generation and recovery have separate in-memory admission budgets before body decoding. New pairing allows a burst of five requests per source and refills six per minute. Across the relay the burst is at most twelve and refill at most ninety per minute. At most three offers may be outstanding per source. Shared networks can share a limit. Pending requests and ingress buckets expire in memory. Neither stores source addresses in the device database. Railway deployments use the public edge X-Real-IP header for fairness only. Direct instances use the socket address. Never use this value for authorization. Rate limits reset on restart and apply per process. Verified traffic also has persistent quotas. Revocation and operator controls have separate capacity from ordinary traffic.

These limits bound application work. Upstream bandwidth, connection slots and the provider edge can still saturate. Monitor Railway HTTP status counts, CPU and memory. During sustained overload pause new pairing with the operator controls while keeping revocation available. Preserve the deployed private network and volume settings. Never send production traffic to test limits.

## Security operations for maintainers

### Follow an authorization decision

| Boundary | What to check in review | Source |
| --- | --- | --- |
| Browser to native host | The local control credential stays on the computer. Keep native RPC disabled and the control origin fixed. | [Window policy](../src/desktop/window-policy.ts), [HTTP controls](../src/desktop/desktop.ts) |
| Device management | Only the documented operations can leave the host. Timeout, malformed reply and confirmed revocation are distinct outcomes. A timed-out caller cannot consume the next receipt. | [Transport](../src/desktop/management.ts), [receipt schemas](../src/desktop/device-reply.ts), [rotation](../src/desktop/renew.ts) |
| Sharing session | Bind the worker before opening the socket. The worker and host evaluate the same grant independently. Keep signature and durable replay checks in the host. | [Connection](../src/desktop/connection.ts), [session policy](../src/desktop/session-policy.ts), [job authorization](../src/desktop/job-authorization.ts) |
| Engine call | The host selects the loopback port and attaches credentials. Workers only receive the inputs needed for their task. Keep the model server outside Cue's process tree. | [Engine transport](../src/desktop/engine.ts), [worker messages](../src/desktop/engine-data.ts) |
| Worker startup | Verify the packaged helper digest before launch. Wait for the restricted process to acknowledge readiness before sending private data. | [Parent](../src/desktop/decoder-process.ts), [worker](../src/desktop/decoder-worker.ts), [OS checks](../src/desktop/decoder-policy.ts) |

### Triage a failure

1. **Stop work first.** Pause or quit locally. If device access is in doubt, revoke the computer from RoleCall. An offline device and a confirmed revocation mean different things. Retry an unconfirmed removal when the service is reachable.
2. **Record the minimum.** Keep the build tag, OS and CPU, engine type, completion mode, approximate UTC time, affected step and sanitized error category. Never ask for the vault, a raw request, authorization headers, pairing screenshots, private model names or a user's conversation.
3. **Identify the boundary.** A worker startup failure calls for checking the installed files and [OS dependencies](../docs/NATIVE.md). A temporary binding failure should leave sharing offline while Cue retries verification. A confirmed revocation should clear the pairing and preserve engine profiles. An interrupted rotation can leave two candidate credentials. Check both through the normal recovery flow.
4. **Reproduce privately.** Use a disposable OS profile, synthetic engine and test account. Report suspected security defects through [private reporting](https://github.com/Vaudeville-Studios/Cue/security/advisories/new). If relay state is suspect, follow [relay recovery](#recovering-a-relay-from-backup) before restoring traffic.

### Evidence for a release

Run the [native checks](../docs/NATIVE.md) on Windows x64, both macOS architectures and both Linux architectures. The [denial probes](../tests/worker-isolation.test.ts) exercise a fixture under the worker policy. They check access to selected private files, writes, process creation and a network connection. The [package check](../scripts/check-package.ts) separately unpacks the desktop bundle, checks the helper against the build and exercises device, relay and generation messages. The terminal has its own `--check-isolation` smoke test.

Review the tag, workflow run, artifact provenance and final download hashes together. A checksum verifies the bytes against the published list. The build attestation identifies the workflow that produced an artifact. Repackaging changes the digest, so verify the original artifact before wrapping it for download. Record the distinction between automated results and installation, tray, upgrade and real-engine tests in [release readiness](../docs/PREFLIGHT.md).
