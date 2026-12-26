# Cue

Created by ChiBee at Vaudeville Studios. [Staff live test](docs/live-test.md)

A desktop companion, a [headless terminal app](docs/terminal.md) and a separately hosted relay for using local text models from a cloud application. RoleCall is the first client. Cue is text-only. Image generation and ComfyUI workflows are outside the product scope. Cue connects outward without port forwarding or a tailnet.

**Engineering preview.** The default build runs discovery only. Pairing needs a platform-configured build and a running relay. Review [private mode and deployment isolation](docs/PRIVACY.md), the [network contract](docs/PROTOCOL.md) and [security notes](.github/SECURITY.md).

## Using a paired build

1. Open **Add an engine**, choose your engine and confirm the port. Select **Save and scan**. Cue offers a Start button if it finds a supported local executable and the engine is offline. Otherwise start the engine yourself, load a text model and choose **Scan again**.
2. Choose **Pair in browser** in a configured build, or choose **Get pairing code** and enter the code on the RoleCall Cue page on another device.
3. Select **Pair with Cue**. Check the account and the four colors in order. Choose **Show codes** on both screens to compare exact values. Only select **Codes match** and approve on the PC if they agree. Otherwise cancel and start over. If you had to sign in first, use the manual code if the browser lost it.
4. Select the models you want to share. Choose **Chat** for structured messages or **Text** for an OpenAI-compatible streaming completions server that accepts a plain role-labeled transcript. Choose generation limits and choose **Share selected models**. Applying changes stops any active request. The pairing page checks for that computer's models for up to five minutes.
5. Choose Cue in the RoleCall provider list and select a shared model. After changing its mode, apply changes in Cue, reopen the picker and select the model again. Keep the PC awake. The app remembers your model choices and limits for this pairing. Each launch starts paused.
6. Pause to stop serving, cancel one job, or revoke to forget the association. Closing the window exits. To keep sharing, minimize or choose **Hide window** from the tray. Use **Open Cue** in the tray to return, or **Quit Cue** to stop the desktop process.

### Name a computer

Cue shows the assigned Studio ID during pairing. After approval, pause sharing, enter an optional computer name, then choose **Save name**. Clear the field and save to restore the Studio ID. The name stays with this pairing. In RoleCall private mode the next shared inventory carries the name to RoleCall. Offline devices retain the assigned Studio ID.

### Integrating another site

The native integration encrypts prompts and replies between the platform backend and Cue. RoleCall private mode disables app keys. Only an explicitly separate interoperability deployment can use relay-readable app keys. For basic text chat, use the OpenAI-compatible [inference endpoints](docs/PROTOCOL.md#inference) from a trusted backend. The user must explicitly enable an app key. One key covers all models the desktop shares on that device, including future selections. Replacing it disconnects all clients using the old key. Give users that scope information before asking for a key.

For native account pairing, see [enrollment](docs/PROTOCOL.md#enrollment). The current gateway serves one platform per deployment. A separate site needs its own relay, signing identities and matching desktop configuration. The SDK is available locally from source. There is no shared partner registration service.

### Rehearse without a model

Run `bun --no-env-file scripts/trenchcoat.ts` in this checkout. It prints a temporary loopback port. While sharing is paused, add an Ollama instance named `rehearsal` in **Add an engine** or **Manage local engines** using that port. Keep your usual engine profile unchanged. Scan and choose **astra-in-a-trench-coat**. No Ollama install, API key, model download or GPU is needed.

Use synthetic text only. The runner returns a scripted line. Send exactly `wait` to get a first chunk and practice stopping generation. The runner does not interpret, log or forward prompts. RoleCall can still store messages when connected. Remove the test profile after use and stop the process with Ctrl+C. A new run picks a new port.

For a self-contained check that needs no account or hosted service, run `bun --no-env-file test tests/engine.test.ts tests/bridge.test.ts`. Test engines close automatically.

### One list across engines

Open **Add an engine** or **Manage local engines** while sharing is paused. Cue starts with no engines configured. Enable LM Studio, Ollama, llama.cpp, vLLM, MLX LM, LiteLLM, Unsloth Studio, Transformers Serve or LocalAI by selecting a profile and confirming its actual port. A library by itself is insufficient. Run its server with OpenAI-compatible model listing and streaming chat enabled. No folder selection or disk scan is involved. Add another instance with a distinct port and label to use the same engine twice. A port cannot establish the identity of an engine. Check what is listening before saving a key.

**Save and scan** checks the enabled local ports. If prompted to check the key, verify the bearer credential. If the API route is missing, confirm the server exposes /v1/models. For timeouts, wait for the engine to finish starting or adjust discoveryMs. A cached model may load on first use and need more time than a warm request. Check the chat template if a listed model rejects conversations. A blank key clears the saved key. Use the pen beside a saved engine to edit its settings. The trash can removes that connection after confirmation. Pause sharing before editing or deleting. Saving changes resets model choices for that engine and disables automatic engine startup. If you see Offline, start the server. For API access errors check the port, key, API path and server logs. If you see an empty list, load a supported text model and scan again. Discovery does not prove streaming compatibility or local-only processing. Proxies and some engines can forward prompts elsewhere.

Pair, select models from any combination of engines, then start sharing. RoleCall gets the selected list. Each request targets one device, engine and model. Pause and refresh your selection to change the shared inventory.

### Optional Windows startup

**Open at Windows sign-in** is off by default in packaged builds. Disable it before uninstalling. After sharing models, you can also enable **Start saved engines when Cue opens**. Cue checks only the engines for that selection at the first scan. Adding a new model resets engine startup to off. Starting an engine does not share any model.

Cue checks for `%LOCALAPPDATA%\Programs\Ollama\ollama.exe` and `%USERPROFILE%\.lmstudio\bin\lms.exe`. It starts only loopback servers. Cue sets OLLAMA_NO_CLOUD=1 for Ollama processes it starts. This affects other clients using that process. Start Ollama separately if you manage its cloud settings yourself. Quitting Cue stops the Ollama process it started. LM Studio manages its own server after the CLI returns. Check engine logging and cloud offloading locally.

For a trusted OpenAI-compatible client in a separate non-private development environment, create an app key on the paired desktop and use the relay origin plus /v1 as its base URL. Copy the key during its 30-second display. Choose Disable app access to invalidate it without unpairing. It remains valid until replaced or revoked and can use **every model shared by this device**, including future selections.

## Development

Use Bun 1.4.2 and Node 22+ for development. Electrobun 2.0.8 fetches its matching Hutch toolchain on first build and generates the SDK under `.hutch/devkit`. Build once before type checking. The following checks do not launch a desktop window.

```powershell
bun install --frozen-lockfile
bunx playwright install chromium --only-shell
bun run build:dev
bun run verify:ci
bun run check:ui
bun run review
bun audit
bun run package
```

Configure two distinct Ed25519 signing pairs in protected server infrastructure. Set CUE_ORIGIN to the public HTTPS relay origin without a trailing slash. Give the gateway only CUE_MANAGEMENT_PUBLIC and CUE_GENERATION_PUBLIC as base64 SPKI DER. Keep private keys in the respective platform services. See [the protocol](docs/PROTOCOL.md) for the request contract. Run `bun src/relay/gateway.ts` in a protected working directory. The default bind is 127.0.0.1 port 8743. PORT and PLATFORM (default RoleCall) set the port and display name. Configure CUE_OPERATIONS_PUBLIC for independent signed safety commands. Use a separate directory, bridge.sqlite database and credential per platform. Keep signing keys out of desktop environments.

## Changing limits

The desktop model controls set output tokens, simultaneous jobs, FIFO waiting slots, timeout, request and response KiB, and model count per pairing. Select Apply changes to reconnect. The button shows progress, then the shared model count. Check the confirmation beneath it for the applied output limit. Recent activity includes desktop refusals. If the clock warning appears, synchronize your system clock. Requests rejected before reaching Cue appear only in the platform. Waiting counts toward the deadline. Activity reports session timing and token rate when usage is available. Installed and loaded states depend on engine metadata. The connected view previews the lower of local and relay settings. Local cancel stops all active generations. Cancelling from a platform stops the corresponding request. Increasing output tokens can also require increasing the engine response budget because it counts streaming metadata.

Cue creates limits.json in its application data directory. Quit before editing. This advanced file controls discovery and control sizes, discovery, launcher (launcherMs), management, binding and handshake timeouts, activity history and the per-connection replay cache. An exhausted cache forces reconnection. Remove the file to regenerate defaults. Invalid settings prevent startup.

Run `bun src/relay/policy.ts` to print the complete relay defaults. Edit this JSON and pass it as CUE_POLICY when starting the relay. Omitted top-level fields use defaults. Supply all fields of limits together. The operator controls the device, enrollment, socket and per-minute quotas, pairing and signature lifetimes, idle timeout and shared generation ceilings. Set queued to zero to reject work when busy. Other numeric limits require positive integers. Restart to apply. The operator must also coordinate upstream proxy limits. Cryptographic formats, identifier syntax, supported sampling ranges and runtime numeric representation remain protocol constraints.

In a separate shell for loopback development run

```powershell
$env:BRIDGE_URL='http://127.0.0.1:8743'
bun run dev
```

For hosted testing put the relay behind a trusted HTTPS reverse proxy with WebSocket upgrades, streaming without buffering, a timeout above 125 seconds, ingress limits and sanitized logs. Use a single instance with persistent storage. Set CUE_INVENTORY_PUBLIC to the platform inventory P-256 SPKI public key as base64 DER. Set CUE_GENERATION_PUBLIC to the same base64 Ed25519 public key used by the gateway. Set BRIDGE_URL to the exact public HTTPS origin without trailing slash in a build shell and run `bun run package`. To enable the browser handoff, also set CUE_PAIRING_ORIGIN to the trusted HTTPS web app origin that serves /cue. The desktop constructs the link from that build setting. No platform private keys belong in the desktop build. RoleCall independently requires HTTPS.

The Windows package build produces `artifacts/win-x64-Cue-Setup.zip`. It contains an unsigned installer for private testing. A build without BRIDGE_URL cannot pair. Automatic updates are disabled. Do not distribute the intermediate files in dist. Quit and revoke before uninstalling.

## Review

Open `dist/review/Cue.html` after `bun run review`. The offline preview embeds the desktop controls with sample data. Local engines can be detected before pairing. Model selection appears after desktop approval, and activity appears when sharing begins or session history exists. Panels, controls and switch thumbs use square corners. The Premiere theme uses zinc surfaces, crimson actions and the Vaudeville Cinzel Black font embedded offline (see branding/fonts/LICENSE.txt). The Identity view includes six Orbit studies alongside the original four marks. Select a design and use Try on desktop to compare it in the header. Reprise is the default mark. The build renders it from branding/logo.svg with headless Chromium for the launcher and tray. Activity shows session times, outcomes and durations without prompt text. The tray and RoleCall pages are simulations. No connection or key is created. [Preflight and remaining work](docs/PREFLIGHT.md).

## Design

Cue follows Hoplight's local administration boundary, device approval and connection state approach. Hoplight's Go sidecar resolves a private tailnet owner and proxies HTTP. Cue runs a restricted outbound protocol directly in Bun. Electrobun wraps the bundled loopback page in a sandboxed native window. The desktop service owns generation state independently of window visibility. RoleCall's React UI remains a separate client.

### Repository layout

| Folder | What lives there |
| --- | --- |
| [Desktop](src/desktop) | Native window, pairing, model sharing, engine requests and credential storage |
| [Terminal](src/cli) | Headless commands using the desktop service |
| [Relay](src/relay) | Device enrollment, account routing and streamed responses |
| [Shared](src/shared) | Protocol, limits, branding and the engine catalog |
| [Interface](ui) and [branding](branding) | Window controls, styles, fonts and icons |
| [Engine definitions](engines) | Local engine profiles compiled into the app |
| [SDK](sdk) | Server integration for platforms using Cue |
| [Tests](tests) and [scripts](scripts) | Regression tests, build tools and browser checks |
| [Documentation](docs) and [deployment](deploy) | Guides, protocol details and operator configuration |

Licensed under [AGPL-3.0-or-later](LICENSE).

## Forking the desktop

Edit branding/brand.json for name, publisher, mark label and a unique reverse-DNS identifier. Replace branding/logo.svg with a self-contained square SVG, change branding/theme.css and supply branding/fonts/Display.ttf with its redistribution license in branding/fonts/LICENSE.txt. Keep the embedded font placeholder. Run `bun run review` and rebuild on the target OS. The same assets drive the header, tray and launcher. The original identifier preserves Cue's credential and startup names and fixed control port. Forks use their own identifier and an ephemeral control port, so multiple instances are possible. Branding never changes the wire protocol or relay trust. Configure your own relay, keys and signing separately.

## Platform integration

See the [server TypeScript SDK](sdk/README.md) for pairing, inventory, revocation, completion and streaming. RoleCall continues to use its independent HTTP implementation. The SDK is a separate AGPL package.

See [native build prerequisites](docs/NATIVE.md). The desktop build targets Windows, macOS and Linux. Only Windows has sign-in registration. On macOS and Linux the launcher checks ~/.lmstudio/bin/lms and either /Applications/Ollama.app/Contents/Resources/ollama or /usr/local/bin/ollama. Other installs can be started manually. An unlocked system credential store is required. The preview workflow builds on each OS. Native operation still requires verification on each target.

See [Contributing](.github/CONTRIBUTING.md) to add a compatible engine or report a problem.

## Manual updates

Use **Check & download update** or enter `update` in the terminal and check `status`. A configured build contacts GitHub only on request. Install the verified ZIP manually. See [release setup and trust limits](docs/updates.md).

**Reset Cue** under Startup and sharing requires confirmation. It pauses sharing and revokes the pending or active connection before removing local settings, including saved engine credentials and sign-in startup. Retry online if revocation fails. Installed models, chats, administrator policy and replay protection remain intact.

For local generation, use the Chat Completion or Text Completion tab in RoleCall Generation to customize sampling separately for each format. The mode selected when sharing in Cue determines which settings apply. See [the protocol](docs/PROTOCOL.md) for compatibility and limits.

Recent activity identifies the completion endpoint, local port and HTTP status when an engine rejects a request. For a 404 check the saved port, model and Chat or Text mode. Editing a saved engine replaces its settings. Use Add another instance to keep two ports for the same engine.

Disconnect and revoke closes the relay session and removes local authorization. A configured relay asks RoleCall to erase the corresponding public key immediately. Scheduled cleanup reconciles missed notifications. Reconnecting requires fresh pairing. See [the protocol](docs/PROTOCOL.md) for deployment settings.
