# Contributing to Cue

Read [README](README.md), [the protocol](PROTOCOL.md) and [security boundaries](SECURITY.md). Follow [the local build steps](README.md) with a frozen install. You can work on discovery, streaming, pairing and the SDK without a cloud account or GPU. The default build has no relay. Use disposable servers, signing identities and stores.

## Adding a text engine

1. Check whether the engine lists model IDs at GET /v1/models and supports streamed POST /v1/chat/completions. Document the server command or UI setting, tested version, authentication and whether it can contact a cloud service.
2. For a compatible server, create engines/<lowercase-id>.json with label, port and automatic fields. See engines/ollama.json for the shape. Set automatic to false. Keep model IDs opaque after the engine prefix. Look for port collisions and prove the profile can use a different port. Never derive the destination from a model ID.
3. Use the existing profile UI, credential store and loopback transport. No new remote control actions, URL overrides, folder scanning or generic executable launchers. Discuss incompatible endpoints before adding adapters.
4. Add synthetic fixtures for relevant quirks. Include a negative case. Keep prompt text, credentials and user directories out of sample logs and fixtures. Check that disabled engines receive no traffic, including after restart.
5. Run `bun run verify:ci`, `bun run check:ui` and `bun run review`. For SDK changes also pack the SDK and run `node scripts/sdk-smoke.mjs`. Report OS, architecture, server version and whether results are simulated, native or packaged. Do not commit generated files.

## Reporting

For ordinary bugs include a minimal synthetic reproduction, expected and actual behavior, and which build you used. For possible security issues follow SECURITY.md privately. Never attach pairing URLs, real keys, prompts, raw database files or unredacted network captures.
