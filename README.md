# Cue

Use a model on your computer to write replies in [RoleCall](https://rolecallstudios.com). You can play on your phone while your computer runs the model. You choose what to share and when to pause.

Created by **[ChiBee](https://github.com/Coneja-Chibi)** at **Vaudeville Studios**.

## Install Cue

Install Cue on **the computer that runs your model**, even if you play on your phone.

> **Staff preview.** For RoleCall, ask the testing team for the current pairing-enabled build. The older 0.1.0 preview predates the pairing fixes. There is no public installer yet.

| System | How to get started |
| --- | --- |
| **Windows x64** | If you have the current staff ZIP, choose **Extract All**. Keep the `.installer` folder beside **Cue-Setup.exe** and open **Cue-Setup.exe**. Cue needs WebView2 and Windows Credential Manager. |
| **macOS 14 or later** | No verified Mac installer yet. To try local model detection, unlock your login Keychain and follow the Git steps below in Terminal. |
| **Linux desktop** | No verified Linux installer yet. Use a desktop session with an unlocked keyring. [Install the Linux dependencies](docs/NATIVE.md), then follow the Git steps below in a terminal. |

### Run from Git (all three systems)

This lets you check whether Cue can find your models. **A standard Git build can't pair with RoleCall.** If you already installed the staff build, skip to [your first reply](#get-your-first-reply).

You'll need access to this private repository, [Git](https://git-scm.com/downloads), [Node.js 22 or later](https://nodejs.org/en/download) and [Bun 1.4.2](https://bun.sh/). Open PowerShell on Windows or Terminal on macOS or Linux.

```sh
git clone https://github.com/Vaudeville-Studios/Cue.git
cd Cue
bun install --frozen-lockfile
bun run setup
cue
```

After setup, type **`cue`** from any folder to open the desktop app. Keep the checkout in place. Setup adds a launcher to your Bun bin folder and prints its location. If your terminal can't find it, add that folder to your PATH and reopen the terminal. To remove the shortcut, delete only the printed launcher file.

After pulling changes, run `bun run setup` again from the Cue folder. To create a local package instead, run `bun run package` and look in `artifacts`. Packaging alone doesn't enable pairing.

## Get your first reply

You'll need a RoleCall account and a text model running in an app like **Ollama** or **LM Studio**.

1. **Find your model.** Start your model app and turn on its local server. In Cue, choose **Add an engine**, select the app, check that the port matches, then choose **Save and scan**. Look for your model's name under the engine.
2. **Link your computer.** Choose **Pair in browser**. Playing on another device? Choose **Get pairing code** and enter it on [RoleCall's Cue page](https://rolecallstudios.com/cue). Sign in and choose **Pair with Cue**.
3. **Check both screens.** Compare the account ID and the four colors in order. Use **Show codes** on both screens to compare the exact values. If anything differs or you didn't start the request, cancel. If everything matches, choose **Codes match** in RoleCall, then **Approve text generation** in Cue.
4. **Start sharing.** Select a model. Start with **Chat** unless your model needs **Text** completion. Choose **Share selected models** and wait for RoleCall to list the model under **Connected**.
5. **Open a scene.** In the model picker, choose **Cue** in the provider row, select your model and send a message. Check **Recent activity** in Cue to see how it went.

## While you play

Keep your computer awake and Cue running. Minimize Cue to keep sharing. Closing the window stops Cue. Each time you open it, sharing starts paused.

- **Pause sharing** stops requests and keeps your pairing. While paused, use the pen beside an engine to edit it or the trash can to remove it.
- **Disconnect and revoke** unlinks this computer. You'll need to pair again to use it.
- **Reset Cue** also clears saved settings and engine keys after confirmation. Your installed models and RoleCall chats stay intact.

## Can't see Cue in the model picker?

Cue appears only while a model is shared. Check that your model app is running, choose **Scan again** in Cue, then share the model and reopen the picker. If you switched between **Chat** and **Text**, choose **Apply changes** and select the model again in RoleCall.

## Where do my messages go?

RoleCall prepares and stores your chats. Messages and replies are encrypted between RoleCall and Cue. Your model app reads the messages to generate replies. Check its cloud settings if you want generation to stay on your computer.

[Privacy](docs/PRIVACY.md) | [Security](.github/SECURITY.md) | [Contributing](.github/CONTRIBUTING.md) | [License](LICENSE)
