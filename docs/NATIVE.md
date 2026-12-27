# Native desktop handoff

Build each preview on the target OS. [Electrobun platform guide](https://docs.electrobun.dev/electrobun/guides/cross-platform-development/) and [Bun credential stores](https://bun.com/docs/runtime/secrets) describe runtime requirements. Cue's native support matrix remains provisional until the packaged app passes the checks below.

| Host | Runtime and credentials | Startup |
|---|---|---|
| Windows | WebView2 and Credential Manager | Optional sign-in setting in installed Cue |
| macOS 14+ | WKWebView and unlocked login Keychain | Use Login Items for the installed app |
| Linux desktop | GTK 3, WebKitGTK 4.1, libseccomp.so.2, libsecret and an unlocked Secret Service on the session bus | Use the desktop's Startup Applications settings |

On Ubuntu install libgtk-3-0, libwebkit2gtk-4.1-0, libayatana-appindicator3-1, librsvg2-2, libseccomp2 and libsecret-1-0. Provide a desktop keyring such as GNOME Keyring. A headless machine with only SSH is outside this desktop target. Cue has no plaintext credential fallback. If the tray is unavailable, closing the window quits. Verify actual tray access before relying on it, especially with GNOME extensions.

## Reproducible local checks

Run `bun run setup` with Bun 1.4.2 to build with RoleCall pairing. Install Node 22 or later for development checks. Only the browser tests and design tools need Playwright browsers. The following commands cover development and testing. First build downloads the Electrobun toolchain. Linux browser dependency setup may need administrator rights on a build machine. Run Cue as a normal user.

```sh
bun install --frozen-lockfile
bunx playwright install --with-deps chromium --only-shell
bunx playwright install --with-deps webkit
bun run build:dev
bun run verify:ci
bun run check:ui
bun run check:ui --webkit
bun run review
bun run package
```

Inspect artifacts/ on the target host. The manual private workflow stages Mac and Linux downloads for one day. Public tag builds also stage an inventory. See [release readiness](PREFLIGHT.md) for current status. Treat platform trust warnings as release blockers. Never disable OS verification to install a preview.

## Native acceptance

Use a disposable OS account and synthetic engine. Confirm icons, first launch, offline discovery, readable controls, pairing code handoff, and cancellation. Lock the vault and check for clear errors. Verify a clean restart restores choices while keeping sharing paused. Revoke, restart and confirm access stays revoked. Check uninstall and manually remove any OS login entry. Record OS, CPU, WebView version, artifact checksum and results.

### Tray checks

On Windows the tray icon opens a native popup in a separate worker. The menu script is embedded in the desktop bundle. Confirm the popup works without a separate `windows-menu.js` file. Use the actual tray menu for these checks. Calling the application handlers directly skips native selection.

1. Dismiss the menu. Sharing and visibility should stay unchanged.
2. Hide and reopen the same window. Leave the menu open during a synthetic generation and confirm the reply continues.
3. Cancel a running generation. Confirm it stops and a new request still works. Pause sharing and confirm new requests stop.
4. Hide the window and choose Quit. Check that the icon, process and local listener disappear. Relaunch and verify sharing starts paused.
5. Close the window with and without tray support and verify the same shutdown behavior.

See [release readiness](PREFLIGHT.md) for packaging results by version. Native installation and operating-system behavior still need the checks above.

## Engine worker checks

On a clean native build, run `bun test tests/worker-isolation.test.ts tests/decoder.test.ts tests/engine.test.ts` after setup. The integration tests use a synthetic loopback engine for every catalog profile and both completion modes. Test real vendor applications separately. After `bun run package`, run `bun scripts/check-package.ts` to unpack the desktop archive and exercise the bundled helper. Run the terminal artifact with `--check-isolation` too. Test a real install and shutdown separately. See [engine worker boundaries](../.github/SECURITY.md#engine-workers).

The desktop accepts a model list of up to 4 MiB by default. In `limits.json`, `discoveryKiB` can be set from 1 to 24,575. The upper bound leaves space for base64 encoding and framing within the worker's 32 MiB message limit. Larger settings prevent startup. Reduce the value and restart Cue.
