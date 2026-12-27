# ![Cue](branding/readme.png)

Use a model on your computer to write replies in [RoleCall](https://rolecallstudios.com). You can play on your phone while your computer runs the model. You choose what to share and when to pause.

Created by **[ChiBee](https://github.com/Coneja-Chibi)** at **Vaudeville Studios**.

## Install Cue

Install Cue on the computer that runs your model. You can use RoleCall on another device.

Anyone with a RoleCall account can [pair a computer with Cue](https://rolecallstudios.com/cue). You will confirm the request in both apps, then choose which models to share.

### Download the [0.1.4 desktop preview](https://github.com/Vaudeville-Studios/Cue/releases/tag/v0.1.4-preview)

**KoboldCpp 1.127.1** users who saw **Check local API access** can choose **Scan again** after updating.

Start your model server yourself, then open Cue. Cue no longer starts Ollama or LM Studio for you. If you use Linux, check the [desktop requirements](docs/NATIVE.md) for libseccomp. [See what changed](https://github.com/Vaudeville-Studios/Cue/releases/tag/v0.1.4-preview).

These builds are unsigned and may replace an existing installation. Use a test account and sample text. If your operating system blocks the installer, stop and wait for a signed build.

| Your computer | Download | After extracting the ZIP |
| --- | --- | --- |
| Windows, Intel or AMD | [Windows x64](https://github.com/Vaudeville-Studios/Cue/releases/download/v0.1.4-preview/com.rolecallstudios.cue-desktop-win32-x64-v0.1.4.zip) | Keep the `.installer` folder beside **Cue-Setup.exe**. Open **Cue-Setup.exe**. |
| Mac with an Apple chip | [Apple silicon](https://github.com/Vaudeville-Studios/Cue/releases/download/v0.1.4-preview/com.rolecallstudios.cue-desktop-darwin-arm64-v0.1.4.zip) | Open the disk image and drag **Cue** to **Applications**. |
| Mac with an Intel processor | [Intel Mac](https://github.com/Vaudeville-Studios/Cue/releases/download/v0.1.4-preview/com.rolecallstudios.cue-desktop-darwin-x64-v0.1.4.zip) | Open the disk image and drag **Cue** to **Applications**. |
| Linux, Intel or AMD | [Linux x64](https://github.com/Vaudeville-Studios/Cue/releases/download/v0.1.4-preview/com.rolecallstudios.cue-desktop-linux-x64-v0.1.4.zip) | Extract the `.tar.gz` file and follow **README.txt**. |
| Linux, ARM processor | [Linux ARM64](https://github.com/Vaudeville-Studios/Cue/releases/download/v0.1.4-preview/com.rolecallstudios.cue-desktop-linux-arm64-v0.1.4.zip) | Extract the `.tar.gz` file and follow **README.txt**. |

Running Cue over SSH? [Download the terminal edition](docs/terminal.md) for the computer that runs your model.

On a Mac, **About This Mac** shows your chip or processor. Cue requires macOS 14 or later. Linux users can check the [desktop requirements](docs/NATIVE.md).

<details>
<summary>Check your download</summary>

Compare your ZIP's SHA-256 value with the matching filename in [SHA256SUMS](https://github.com/Vaudeville-Studios/Cue/releases/download/v0.1.4-preview/SHA256SUMS). Open a terminal in your downloads folder and replace `filename.zip` with the name you downloaded.

| System | Command |
| --- | --- |
| Windows PowerShell | `Get-FileHash filename.zip -Algorithm SHA256` |
| macOS | `shasum -a 256 filename.zip` |
| Linux | `sha256sum filename.zip` |

If the values differ, discard the ZIP. A matching checksum helps detect a damaged download. It doesn't verify who published the file.

</details>

<details>
<summary>Run from Git instead</summary>

Git builds include RoleCall pairing. You can add an engine before or after pairing. Setup installs the build dependencies automatically.

You'll need [Git](https://git-scm.com/downloads) and [Bun 1.4.2](https://bun.sh/). Open PowerShell on Windows or Terminal on macOS or Linux.

```sh
git clone https://github.com/Vaudeville-Studios/Cue.git
cd Cue
bun run setup
cue
```

After setup, type **`cue`** from any folder to open the desktop app. Keep the checkout in place. Setup adds a launcher to your Bun bin folder and prints its location. If your terminal can't find it, add that folder to your PATH and reopen the terminal. To remove the shortcut, delete only the printed launcher file.

**Seeing Discovery only in an older Git installation?** Quit Cue, then run these commands in your existing Cue folder. Your saved engines stay in place.

```sh
git pull --ff-only
bun run setup
cue
```

To build an installer instead, run `bun run package` and look in `artifacts`.

</details>

## Get your first reply

Start with the illustrated guide for [Ollama](https://rolecallstudios.com/local-models/ollama), [LM Studio](https://rolecallstudios.com/local-models/lmstudio) or [KoboldCpp](https://rolecallstudios.com/local-models/koboldcpp). You can also [browse all local model setup guides](https://rolecallstudios.com/local-models).

1. **Find your model.** Start your model app and turn on its local server. In Cue, choose **Add an engine**, select the app, check that the port matches, then choose **Save and scan**. Look for your model's name under the engine.
2. **Link your computer.** Choose **Pair in browser**. Playing on another device? Choose **Get pairing code** and enter it on [RoleCall's Cue page](https://rolecallstudios.com/cue). Sign in and choose **Pair with Cue**.
3. **Check both screens.** Compare the account ID and the four colors in order. Use **Show codes** on both screens to compare the exact values. If anything differs or you didn't start the request, cancel. If everything matches, choose **Codes match** in RoleCall, then **Approve text generation** in Cue.
4. **Start sharing.** Select a model. Start with **Chat** unless your model needs **Text** completion. Choose **Share selected models** and wait for RoleCall to list the model under **Connected**.
5. **Open a scene.** In the model picker, choose **Cue** in the provider row, select your model and send a message. Check **Recent activity** in Cue to see how it went.

### Using another model server

For [KoboldCpp](https://github.com/LostRuins/koboldcpp), choose **KoboldCpp** and check the port (usually 5001). For an unlisted server, choose **Custom OpenAI-compatible** and enter its local API port. For example, if the server shows `http://127.0.0.1:8000/v1`, enter `8000`. Cue needs model listing and streaming chat or text completions.

## While you play

Keep your computer awake and Cue running. Minimize Cue to keep sharing. Closing the window stops Cue. Each time you open it, sharing starts paused.

Cue allows five minutes per request by default, including queue time and loading the model. Existing saved limits stay in place. Check **Generation limits** for the effective relay limit. If a first reply times out, load the model in your engine before sending a message.

- **Pause sharing** stops requests and keeps your pairing. While paused, use the pen beside an engine to edit it or the trash can to remove it.
- **Disconnect and revoke** unlinks this computer. You'll need to pair again to use it.
- **Reset Cue** also clears saved settings and engine keys after confirmation. Your installed models and RoleCall chats stay intact.

## Can't see Cue in the model picker?

Cue appears only while a model is shared. Check that your model app is running, choose **Scan again** in Cue, then share the model and reopen the picker. If you switched between **Chat** and **Text**, choose **Apply changes** and select the model again in RoleCall.

## Where do my messages go?

RoleCall prepares and stores your chats. Messages and replies are encrypted between RoleCall and Cue. Your model app reads the messages to generate replies. Check its cloud settings if you want generation to stay on your computer.

[Privacy](docs/PRIVACY.md) | [Security](.github/SECURITY.md) | [Contributing](.github/CONTRIBUTING.md) | [License](LICENSE)
