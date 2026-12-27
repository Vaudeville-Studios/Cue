# Manual release downloads

The button and terminal command use the same local operation. The relay has no update command. An unconfigured build cannot download updates. A configured build asks GitHub for the latest signed manifest for its edition, platform and architecture. GitHub sees the network request. No pairing details or chat contents accompany it.

Only a newer stable version is downloaded. Cue checks the archive against the SHA-256 digest in the Ed25519 signed manifest before renaming it in a unique folder under `updates` in Cue’s application data folder on desktop or `~/.com.rolecallstudios.cue-updates` in the terminal. It never extracts, runs or installs the archive. Adjust updateMiB (512), updateMs (180000) and controlKiB (32 for the manifest and shared control messages) in limits.json. Quitting interrupts downloads. A forced exit may leave a partial file.

## Preparing a release

1. Choose a public GitHub owner/repository. Keep an independent Ed25519 signing key offline. Set CUE_UPDATE_REPO and CUE_UPDATE_PUBLIC (SPKI public PEM) when building. Never supply a private key to the application build. Leave both unset for development. The installed build must already trust this public key.
2. Set the package version to the release version. Package a reviewed ZIP for each edition and target. The artifact name is the brand identifier, desktop or terminal, win32 or linux or darwin, and x64 or arm64, separated by hyphens. Append -v1.2.3.zip for version 1.2.3.
3. From the archive directory, run `bun --no-env-file /path/to/scripts/sign-update.ts OWNER/REPO ARTIFACT 1.2.3` with the private PKCS8 PEM supplied on stdin from secure storage. Inspect the outputs. Attach ARTIFACT.jws and ARTIFACT-v1.2.3.zip to the same latest public GitHub release tagged v1.2.3. Test the prior build against the new release before announcing it.
4. A stale feed can hide a release. A compromised signing key requires an independently verified replacement build. The manifest signature provides archive verification through Cue only. Operating system signing and notarization are separate.
