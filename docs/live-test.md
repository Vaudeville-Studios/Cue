# Staff live test

Use a disposable scene with synthetic text. RoleCall stores the scene. The test engine gives scripted responses and never echoes prompts.

1. Start the fixture with `bun --no-env-file scripts/trenchcoat.ts` and set a local Ollama profile to its printed loopback port. If already running on the standard Ollama port, use Scan again.
2. Sign in as a RoleCall admin within five minutes of pairing. Choose Pair in browser or enter the Cue code at https://rolecallstudios.com/cue. Settings and + Connect Provider also lead here. Compare the account and all four code groups. Stop on any mismatch. Approve on both screens.
3. Share only astra-in-a-trench-coat. Select it under Local Models in chat. Send a synthetic message, check for the scripted trench coat reply, reload the scene and verify persistence and unchanged hosted credits.
4. Send wait to hold a streaming response if the final message reaches the engine unchanged. Cancel from chat and then repeat from Cue. Revoke in Settings during work and confirm the old connection remains revoked after restart.
5. Stop the fixture. Repeat with another device before wider distribution. A scripted response cannot verify GPU use or real model performance.

This preview lacks an OS signature. Use manual private GitHub release downloads. The anonymous updater cannot access a private repository.
