# Native desktop handoff

Build each preview on the target OS. [Electrobun platform guide](https://docs.electrobun.dev/electrobun/guides/cross-platform-development/) and [Bun credential stores](https://bun.com/docs/runtime/secrets) describe runtime requirements. Cue's native support matrix remains provisional until the packaged app passes the checks below.

| Host | Runtime and credentials | Startup |
|---|---|---|
| Windows | WebView2 and Credential Manager | Optional sign-in setting in installed Cue |
| macOS 14+ | WKWebView and unlocked login Keychain | Use Login Items for the installed app |
| Linux desktop | GTK 3, WebKitGTK 4.1, libsecret and an unlocked Secret Service on the session bus | Use the desktop's Startup Applications settings |

On Ubuntu install libgtk-3-0, libwebkit2gtk-4.1-0, libayatana-appindicator3-1, librsvg2-2 and libsecret-1-0. Provide a desktop keyring such as GNOME Keyring. A headless machine with only SSH is outside this desktop target. Cue has no plaintext credential fallback. If the tray is unavailable, closing the window quits. Verify actual tray access before relying on it, especially with GNOME extensions.

## Reproducible local checks

Install Node 22 or later and Bun 1.4.2. From the repository root run the following with relay environment variables unset for a discovery build. First build downloads the Electrobun toolchain. Linux browser dependency setup may need administrator rights on a build machine. Run Cue as a normal user.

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

Inspect artifacts/ on that host. The manual tag workflow stages preview artifacts on public repositories only. This checkout remains local. No public signing identity, notarization or automated update channel is configured. Treat platform trust warnings as release blockers. Never disable OS verification to install a preview.

## Native acceptance

Use a disposable OS account and synthetic engine. Confirm icons, first launch, offline discovery, readable controls, pairing code handoff, and cancellation. Lock the vault and check for clear errors. Verify a clean restart restores choices while keeping sharing paused. Exercise window close, tray restore, pause, quit and relaunch with and without tray support. Revoke, restart and confirm access stays revoked. Check uninstall and manually remove any OS login entry. Record OS, CPU, WebView version, artifact checksum and results.

Windows x64 host evidence covers packaging, archive integrity and headless Chromium and WebKit interaction. The ten macOS icon variants were rendered and dimension checked on Windows. No native app was launched. Native builds and operating-system behavior on macOS and Linux remain unverified.
