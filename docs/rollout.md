# Cue deployment evidence, December 26, 2026

The isolated relay answered HTTPS readiness and signed safety requests. After redeployment the status showed pairing and generation disabled with zero connected desktops, pending pairings or jobs. No live conversation was sent. This does not demonstrate persistent revocation or private network isolation.

## Review

[Remote workers](peer-workers.md) and [distributed inference](peer-clusters.md) compare eight projects. HiveCore is a probable match. The research covers documented controls. The independent RoleCall code recheck passed its original findings about replay, existing chat selection, server gating, timeouts and total output. Neither review certifies a release.

## Delivery

The Windows canary ZIP passed a CRC check. Its setup program has no Authenticode signature. Automatic updating is disabled. Paid signing and notarization are outside this rollout. Keep previews local until distribution is authorized.

For a future public tagged workflow, verify provenance before recommending a manual download. Use an independently confirmed repository, workflow and release tag. The current workflow is .github/workflows/preview.yml. The GitHub CLI accepts:

```sh
gh attestation verify "$FILE" --repo "$REPO" --signer-workflow "$REPO/.github/workflows/preview.yml" --source-ref "refs/tags/$TAG" --deny-self-hosted-runners
```

Stop if verification fails or no attestation exists. This checks artifact provenance. It grants no OS publisher trust and does not install anything. No public workflow has been run for this local build. See [GitHub CLI](https://cli.github.com/manual/gh_attestation_verify).

## Open checks

Check the isolated service network and log retention, reconnect over WSS, deploy the RoleCall port with scoped credentials, run cleanup and confirm backlog drainage. Use disposable accounts and fixtures to exercise a real engine from another device, cancel from both sides, revoke during work, restart and check access stays revoked. Verify installation, vault, tray and startup on each OS separately.
