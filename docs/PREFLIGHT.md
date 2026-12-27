# Cue release readiness

## 0.1.2 desktop preview

The [five desktop packages](https://github.com/Vaudeville-Studios/Cue/releases/tag/v0.1.2-preview) came from [one tagged build](https://github.com/Vaudeville-Studios/Cue/actions/runs/52037447999) at 0de9894. All eight release assets matched their GitHub digests. The Windows installer contains the tray worker. A separate Windows test build dispatched all five menu actions and exited from the hidden state. Clean installation and live pairing remain unverified on these downloads.

## 0.1.1 desktop preview

[Preview downloads](https://github.com/Vaudeville-Studios/Cue/releases/tag/v0.1.1-preview) are for evaluation. Windows x64 came from f9b79c1. The [macOS and Linux build](https://github.com/Vaudeville-Studios/Cue/actions/runs/52029680060) used c00ee93 for both x64 and ARM64. Only the workflow changed between those commits. The five ZIP files match their GitHub asset digests. Source tests and headless browser checks passed. No native installation or live pairing was verified on these packages.

## Before a public release

- [ ] Review history, release assets, workflow logs and distribution rights, including embedded fonts and runtime licenses. Keep signing material out of the checkout. Verify private security reporting is available.
- [ ] Complete an independent security review. Verify the deployed platform and relay configuration, account eligibility, recovery and revocation before expanding pairing access.
- [ ] Build from the intended release commit using the final version and approved public settings. Sign Windows binaries, sign and notarize the macOS app, and authenticate the Linux distribution. Generate checksums only after packaging the final signed files.
- [ ] Complete [native acceptance](NATIVE.md#native-acceptance) on every target. Record results for clean installation, upgrade, cancellation, revocation and uninstall. Resolve any OS trust warning before recommending installation.
- [ ] Produce [signed update manifests](updates.md) offline. Confirm the previous client verifies a newer stable release, rejects tampered packages and can access the release feed without authentication.
- [ ] Publish corresponding source, notices and checksums alongside the reviewed packages. Check the download links and access instructions while signed out. Keep the preview separate from the stable release.

## Historical discovery-only checks

The following notes cover the earlier local discovery build. They do not describe the 0.1.1 packages.

### Original decision

Local engineering preview only. No public deployment, real user account, GPU workload, installer launch or release signing was used in this pass. The Windows canary ZIP is a discovery build from before the latest pause and revocation changes. Rebuild before installer testing. A separate development build checked synthetic example origins and pins. No connected release was produced.

## Reproduce the local checks

Use the commands in [Contributing](../.github/CONTRIBUTING.md#development). Run `bun run review` to create the offline HTML, SVG sources and PNGs under dist/review. Review the identity switcher, pairing flow, model selection and paused state. The review uses the embedded desktop UI with a simulated local service and illustrative RoleCall, tray and relay views. The logo choice affects only the preview.

In a clean checkout of the RoleCall feature branch, install from package-lock.json. Run `tsc --noEmit` and the ten Vitest files listed in docs/cue.md. Never install over a junction to another working tree. This pass used an isolated install with npm lifecycle scripts disabled and no production configuration. It did not run a production Next build.

| Evidence | Result |
| --- | --- |
| Cue verification | 34 tests, 426 assertions and type checks passed |
| Headless Chromium and WebKit controls | Saved options, narrow layout, simulated engine launch, sharing, pause, restart and revoke passed |
| Review | 17 views, identity switching, offline pairing and narrow layout passed |
| RoleCall | 26 focused tests and the focused type check passed. Full isolated source type check passed with --typeRoots ./node_modules/@types to exclude the parent Cue Bun types, and lockfile versions of motion, immer, hast-util-to-html and @testing-library/dom restored in the disposable install |
| Combined synthetic run | Paired code comparison, model selection, encrypted buffered and streamed replies and revocation passed with synthetic account storage. Disconnect all computers interrupted an active synthetic generation. The relay capture excluded the sample prompt and response text |
| Database and controls | All three migrations passed on disposable PostgreSQL with mock auth. Checked access denial, pairing notification, protected pin values and deletion cleanup. Focused tests exercised the operator and cleanup APIs. |
| Windows builds | Malformed public pin rejected. Synthetic HTTPS origin and public pin present in the compiled development bundle. Discovery installer archive passed CRC checks. SHA-256 1DEF561FDCC65DF180B14411DD64C4B57D9CABD0E131CD34DC58D04A73E7D1B0 |
| Cue package audit | No findings reported for 33 packages. Native runtime and downloaded build tools need separate review |

## Railway staging

See [Railway setup](../deploy/RAILWAY.md). The relay started with the required volume mounted. HTTPS readiness and signed safety status succeeded again after redeployment with pairing and generation disabled. WSS, real streaming, revocation persistence and network isolation remain unverified. The cleanup service is provisioned but inactive. See [review record](rollout.md).

## Before connecting a public service

1. Require the verified encrypted native protocol. Check both displays during pairing. Document app-key plaintext access separately. Review metadata exposure and retention before launch.
2. Provision distinct signing identities in protected services. Only the management service receives the management private key. Only the generation worker receives the generation private key. Coordinate public verification keys with the gateway and desktop build. Overlapping public pins are supported. Coordinate rollover with updated desktop builds. Generate no release secrets in the development tree.
3. Use a dedicated unprivileged relay with persistent SQLite state, trusted TLS and WSS, SSE buffering off and no request body, credential, query or stream logging. Restrict ingress at the edge by IP, bytes and connections. Match proxy timeouts to actual policy. Keep signing keys and the RoleCall database inaccessible to the relay. Rehearse restoring without reactivating revoked devices.
4. Complete independent review, including desktop approval, app-key opt-in, signer access across accounts, replay, cancellation, resource accounting and relay compromise. Review the packaged supply chain. Keep updates disabled until signature verification and protected release signing are ready.
5. Release a coordinated protocol version. Older preview bindings without the locally assigned device ID must be revoked and paired again. Publish source and notices with distribution. Verify native installation, close-to-tray, reopen, pause, quit, startup, credential persistence and uninstall on a clean Windows profile. macOS and Linux remain unverified.

## Expected friction and recovery

| Symptom | Check |
| --- | --- |
| Discovery only | Install a build configured for the platform. The default canary cannot pair. |
| Engine offline or empty | Start the local server, load a text model, enable its compatible API and rescan. Discovery uses default IPv4 loopback ports. Custom ports, authentication and unsupported engines require more integration. |
| Card selected but generation stops | Confirm chat streaming and usage support, loaded context, memory, local output budget, relay limits and model availability. A model list alone does not prove compatibility or GPU execution. |
| Missing pairing code | Sign in first and enter the current code manually. Expired and claimed codes cannot be reused. Compare the account on both screens. |
| Offline after reboot | Sharing starts paused. Open Cue and share saved models. The computer must remain awake and online. |
| Repeated reconnects | Check trusted certificates, clock drift, WebSocket support, network filtering, proxy timeouts and relay availability. No direct fallback exists. Interrupted replies are not replayed. |
| Some features still use other providers | Only narrator text is integrated. Tools and auxiliary generations need separate providers. Cue excludes image generation and ComfyUI. |

## Later live acceptance

Use two disposable authenticated accounts on distinct devices and a phone off the host network. Confirm inventory isolation and signed request enforcement. Verify application and engine logs omit bodies, observe the engine's actual GPU activity and check no cloud fallback or managed debit. Test stop from each side, sleep and wake, revocation during generation, restart and attempted reuse of revoked credentials. Record exact builds and observed outcomes before changing readiness status.

## Multi-engine and SDK preview

Windows x64 discovery-only installer built locally. Headless checks covered 17 preview states, a renamed fork, manual port changes, duplicate rejection, disabling a profile and RoleCall handoff through revocation. Simulated endpoints exercised all nine profiles. Two isolated accounts tested same-name models across engines. Bun exercised the SDK against a disposable relay and Node exercised the unpacked SDK with synthetic responses.

Outstanding checks include real provider versions and GPU workloads, native key storage, installed tray and startup behavior, signed builds, independent security review and hosted TLS. The macOS and Linux CI jobs are configured and have not run here.

## Aggregation edge cases

The direct transport regression sends a synthetic credential to a disposable loopback server with an environment proxy configured. The proxy received zero requests, including after a redirect. Additional fixtures cover slow bodies, exact byte limits, cloud aliases, authentication errors, missing routes, malformed choices, usage-only events, split Unicode and cancellation. Deltas already available in one read share an acknowledgement. No live throughput benchmark was performed.

Remaining limitations include IPv4 loopback only, fixed OpenAI-compatible paths, no automatic proof of local execution and no guarantee that a listed model supports chat. A cached model can load slowly. Separate computer and engine IDs distinguish duplicate names but do not bind an ID to specific weights. No automatic replay or provider fallback is attempted.

## Verification scope

The earlier checks used disposable fixtures. They do not establish native installation behavior, production reliability or independent security certification. See the [release checklist](#before-a-public-release) for remaining work.
