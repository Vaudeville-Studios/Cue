# Working on Cue

Read README.md, PROTOCOL.md and SECURITY.md first. Cue is a standalone AGPL desktop companion and gateway. Keep RoleCall integration behind the documented network contract.

## Owners

- protocol.ts extends sdk/src/schema.ts for the wire protocol. limits.ts re-exports sdk/src/limits.ts. Validate both relay and desktop inputs. Keep model destinations local to engine.ts.
- gateway.ts owns enrollment and relay.ts owns HTTP streams. connection.ts owns the outbound desktop session. Preserve cancellation, revocation and account isolation.
- desktop.ts owns local state. controls.ts defines the local control contract. Never expose desktop controls or secrets to the relay.
- main.ts wires Electrobun. Keep native launch side effects out of shell.ts and tests. Window visibility cannot grant access or start a generation. Quit must stop all work.
- branding/theme.css owns the palette and typography. Keep controls offline, keyboard accessible and legible at narrow widths. Support reduced motion. Reuse the current selection and status controls.

## Proof

Keep each authored file under 501 lines and focused on one concept. Change the owner, tests and docs together. Use strict types and fail closed on unknown commands. Avoid extra dependencies and mirrored state.

After a frozen install run `bun run build:dev` to prepare the SDK without launching the app. Run `bun run verify:ci` and `bun run check:ui`. Use only disposable engines, vaults, identities and databases in tests. Keep headless checks independent of native smoke tests. Never automate someone else's active desktop during background work.

The generated SDK, dist, build and artifacts directories are disposable outputs. Check the packaged app and tray on each target before claiming native behavior. Keep update distribution disabled until signing and update verification are in place. Never ship secrets, debug flags or a loopback gateway in release packages.

