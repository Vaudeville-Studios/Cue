# Cue over SSH

Use the executable matching the **GPU computer**, even when connecting from another OS. The file contains the runtime. A graphical desktop, tray, inbound Cue port and separate Bun installation are unnecessary. The machine needs an already running supported inference server. Keep the engine listening on loopback. Use a private, unprivileged account and your usual secure SSH connection.

Download the **Terminal** ZIP for the engine computer from [The Security Update](https://github.com/Vaudeville-Studios/Cue/releases/tag/v0.1.3-preview). Verify the ZIP against SHA256SUMS and extract it before use. On macOS or Linux, if the executable bit is missing, set it with `chmod u+x` on the extracted file.

## Check isolation

Run the executable with `--check-isolation` to start the bundled worker and parse a synthetic reply without pairing, starting an engine or opening your saved session. Linux requires libseccomp2. The terminal extracts its helper into a private temporary directory and removes it on normal exit. If your temporary filesystem disallows execution, set `TMPDIR` to a private directory on an executable filesystem for this command and your session. Leave the system mount policy in place.

## First session

On Windows run `.\Cue-windows-x64.exe` in a terminal. On a Linux x64 host, for example, make the trusted local file executable and start it.

```sh
chmod u+x ./Cue-linux-x64
./Cue-linux-x64
```

1. Check the relay origin shown at startup. The first screen shows discovery results. Nothing is shared yet.
2. Enter `pair`. On a signed-in phone or another computer, enter the one-time code on the platform's Cue page.
3. Enter `pending`. Check the platform, account and **all four groups** against the other screen. RoleCall may identify the account by an opaque alias. If the request was unexpected or anything differs, enter `reject` and start again. Otherwise confirm on the platform, run `pending` again, type `approve` alone and enter the same four groups separated by spaces at the hidden prompt.
4. Enter `scan`. Copy the full engine/model names you want into one `share` command. For example, if the list includes `ollama/story`, enter `share ollama/story`. Every share replaces the current selection. Check `status` for Online before choosing the model in RoleCall.
5. Use `activity` to check outcomes. Use `cancel` to interrupt jobs, `pause` to stop sharing, and `revoke confirm` to disconnect this pairing. Type `quit` or press Ctrl+C to stop Cue. A stopped process cannot serve requests.

The desktop ZIPs do not include the terminal app. The standard terminal build supports pairing with your RoleCall account. You can list local models before pairing.

## Engine and resource controls

Enter `help` for the command list and the compiled engine families. Pause before changing a profile. For a second compatible server enter `configure ollama@second 12500` with its actual port. Add the literal word `key` at the end to get a hidden credential prompt. Never type a secret as part of the command. Replacing a profile without `key` clears its previous credential. Use `remove ollama@second` to remove that profile. Changes remove affected models from the remembered selection. Start the engine separately, then run `scan`.

Enter `limits` to see the output token cap, deadline, simultaneous and queued requests, request and response sizes, and model count. For example, `limits limit=2048 queued=0` stages settings while paused. They take effect on the next `share` or `resume`. The stricter relay and local limits apply. Limits cannot guarantee immediate GPU reclamation by the engine.

## Disconnects and restarts

- The default session keeps credentials in memory. It uses a temporary directory for the replay ledger and encrypted preferences. Revoke before quitting to remove the relay entry. After an unexpected exit, remove any stale computer from RoleCall.
- Start with `--remember` to use the OS credential vault. This requires an unlocked supported credential service. Many minimal Linux servers lack one. Use the default temporary session there. No plaintext fallback is provided. The CLI uses separate vault entries from the desktop and an exclusive local lock for remembered sessions. Its settings directory is the hidden folder named after the brand identifier with a `-terminal` suffix under the account home.
- Remembered sessions start **paused**. Inspect `status` and `scan`, then type `resume` or make a new selection.
- For an intentionally persistent SSH session, run the executable inside your own private terminal multiplexer. For example, use `tmux new -s cue`, run Cue and detach with Ctrl+B followed by D. Reattach with `tmux attach -t cue`. Detaching leaves the process and sharing active. A hangup reaching Cue, EOF or a normal quit stops sharing. A dropped network link may take time to produce a hangup. Pause first if you want immediate disconnection.
- Anyone controlling the same shell, account or multiplexer can interact with Cue. The alternate screen, hidden secret prompts and absence of command history reduce accidental disclosure. They cannot protect against screen capture, recording, a compromised host or a shared account. Type one command at a time. Input guards cannot reliably distinguish every unmarked paste from typing.

## Build and scope

Run `bun run package:cli` with the same reviewed public trust inputs as the desktop build. For another target use `bun --no-env-file scripts/build-cli.ts linux-arm64`, replacing the last argument as needed. Supported build targets in this preview are Windows x64, Linux x64 and ARM64, macOS x64 and ARM64. No signing private key belongs in the executable.

The terminal uses the same private sharing protocol, model controls, queue and cancellation as the desktop. Windows sign-in, the tray and browser launch are desktop features. Use manual pairing on another screen. Private mode disables generic app keys. There is no background daemon or remote command API.

Windows x64 was exercised in a private terminal with the scripted engine. See the [release record](PREFLIGHT.md) for native build and worker checks on each target. The local automated pairing run used a disposable relay, synthetic account and temporary vault. Native system vault persistence, live hosted generation and physical GPU behavior need separate checks.
