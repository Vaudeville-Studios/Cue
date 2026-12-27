# Test pairing without downloading a model

You can test Cue with a scripted reply before running a real model. This checks the connection and controls. It cannot measure GPU performance or model quality.

For local checks without a RoleCall account, follow [Rehearse without a model](../.github/CONTRIBUTING.md#rehearse-without-a-model).

## Check the connection to RoleCall

Use a pairing-enabled build and an account with Cue access. Use a disposable scene and made-up text because RoleCall stores the conversation.

1. [Start the example engine](../.github/CONTRIBUTING.md#rehearse-without-a-model). Keep its terminal open and use the port it prints.
2. [Pair your computer](../README.md#get-your-first-reply). Cancel if the account or any of the four code groups differ.
3. Share only **astra-in-a-trench-coat**. In your scene, choose **Cue** in the provider row and select that model. Send a short test message. Check for the scripted reply and a completed request in Cue.
4. Pause sharing and confirm the model disappears when you reopen the picker. Resume sharing and select it again.
5. Disconnect and revoke the test pairing. Restart Cue and confirm it stays unpaired. Delete the example engine connection and stop the example process with Ctrl+C.

When reporting an issue, include the app version, operating system and the step that failed. Omit pairing codes, account IDs, credentials and chat text.
