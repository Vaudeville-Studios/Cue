# Cue

A Windows companion and a separately hosted relay for using local text models from a cloud application. RoleCall is the first client. Cue connects outward without port forwarding or a tailnet.

**Engineering preview.** The default build runs discovery only. Pairing needs a platform-configured build and a running relay. Read the [network contract](PROTOCOL.md) and [security notes](SECURITY.md).

## Using a paired build

1. Start the LM Studio server or Ollama with a text model. Check cloud offloading and logging in the engine.
2. Open Cue.exe and keep the control tab open. Choose **Get pairing code**.
3. In RoleCall, open Local Models under provider settings or chat configuration. Enter the code and choose **Pair with Cue**. Compare the account ID and platform on both screens. Approve on the PC.
4. Select models, set the output cap and choose **Share selected models**. Each launch starts paused. Applying changes replaces permissions and stops current work.
5. Refresh Local Models on any signed-in device, select the model and continue configuring the chat. Keep the PC awake.
6. Pause to stop serving, cancel one job, or revoke to forget the association. Quit stops the desktop process. Losing contact with the tab for 90 seconds also shuts it down.

For a trusted OpenAI-compatible client, create an app key on the paired desktop and use the relay origin plus /v1 as its base URL. Copy the key during its 30-second display. It remains valid until replaced or revoked and can use **every model shared by this device**, including future selections.

## Development

Tested with Bun 1.4.2 on Windows.

```powershell
bun install --frozen-lockfile
bun run check
bun test
bun audit
bun run package
.\dist\Cue.exe --version
```

Give PLATFORM_KEY a fresh 32-byte lowercase hex secret through the server environment. Run `bun gateway.ts` in a protected working directory. The default bind is 127.0.0.1 port 8743. PORT and PLATFORM (default RoleCall) set the port and display name. Use a separate directory, bridge.sqlite database and credential per platform. Keep the platform key out of desktop environments.

In a separate shell for loopback development run

```powershell
$env:BRIDGE_DEV='1'
$env:BRIDGE_URL='http://127.0.0.1:8743'
bun desktop.ts
```

For hosted testing put the relay behind a trusted HTTPS reverse proxy with WebSocket upgrades, streaming without buffering, a timeout above 125 seconds, ingress limits and sanitized logs. Use a single instance with persistent storage. Set BRIDGE_URL to the exact public HTTPS origin without trailing slash in a build shell and run `bun run package`. Only the origin is compiled into Cue. RoleCall independently requires HTTPS.

Stage only Cue.exe, Install.ps1 and LICENSE from dist for private testing. Install.ps1 copies the program into the current user's LocalAppData Programs folder and adds a Start Menu shortcut. Quit and revoke before removing the shortcut and installed folder. Copy verification does not authenticate the publisher.

## Design

Cue follows Hoplight's local administration boundary, device approval and connection state approach. Hoplight's Go sidecar resolves a private tailnet owner and proxies HTTP. Cue runs a restricted outbound protocol directly in Bun. Its control surface uses bundled HTML on loopback. RoleCall's React UI remains a separate client.

Protocol schemas live in protocol.ts. engine.ts owns fixed local adapters. connection.ts manages jobs and sockets. desktop.ts owns the control capability and credential store. gateway.ts owns enrollment and SQLite. relay.ts handles HTTP consumers and backpressure.

Licensed under [AGPL-3.0-or-later](LICENSE).
