# ![Cue](branding/readme.png)

Use a model on your computer to write replies in [RoleCall](https://rolecallstudios.com). You can play on your phone while your computer runs the model. You choose what to share and when to pause.

Created by **[ChiBee](https://github.com/Coneja-Chibi)** at **Vaudeville Studios**.

## Install Cue

Install Cue on the computer that runs your model. You can use RoleCall on another device.

**Before you download**, sign in and [check your access to Cue](https://rolecallstudios.com/cue). Pairing is currently limited to approved accounts. Installing Cue won't unlock access.

### Download the [0.1.2 desktop preview](https://github.com/Vaudeville-Studios/Cue/releases/tag/v0.1.2-preview)

These builds are unsigned and may replace an existing installation. Use a test account and sample text. If your operating system blocks the installer, stop and wait for a signed build.

| Your computer | Download | After extracting the ZIP |
| --- | --- | --- |
| Windows, Intel or AMD | [Windows x64](https://github.com/Vaudeville-Studios/Cue/releases/download/v0.1.2-preview/com.rolecallstudios.cue-desktop-win32-x64-v0.1.2.zip) | Keep the `.installer` folder beside **Cue-Setup.exe**. Open **Cue-Setup.exe**. |
| Mac with an Apple chip | [Apple silicon](https://github.com/Vaudeville-Studios/Cue/releases/download/v0.1.2-preview/com.rolecallstudios.cue-desktop-darwin-arm64-v0.1.2.zip) | Open the disk image and drag **Cue** to **Applications**. |
| Mac with an Intel processor | [Intel Mac](https://github.com/Vaudeville-Studios/Cue/releases/download/v0.1.2-preview/com.rolecallstudios.cue-desktop-darwin-x64-v0.1.2.zip) | Open the disk image and drag **Cue** to **Applications**. |
| Linux, Intel or AMD | [Linux x64](https://github.com/Vaudeville-Studios/Cue/releases/download/v0.1.2-preview/com.rolecallstudios.cue-desktop-linux-x64-v0.1.2.zip) | Extract the `.tar.gz` file and follow **README.txt**. |
| Linux, ARM processor | [Linux ARM64](https://github.com/Vaudeville-Studios/Cue/releases/download/v0.1.2-preview/com.rolecallstudios.cue-desktop-linux-arm64-v0.1.2.zip) | Extract the `.tar.gz` file and follow **README.txt**. |

On a Mac, **About This Mac** shows your chip or processor. Cue requires macOS 14 or later. Linux users can check the [desktop requirements](docs/NATIVE.md).

<details>
<summary>Check your download</summary>

Compare your ZIP's SHA-256 value with the matching filename in [SHA256SUMS](https://github.com/Vaudeville-Studios/Cue/releases/download/v0.1.2-preview/SHA256SUMS). Open a terminal in your downloads folder and replace `filename.zip` with the name you downloaded.

| System | Command |
| --- | --- |
| Windows PowerShell | `Get-FileHash filename.zip -Algorithm SHA256` |
| macOS | `shasum -a 256 filename.zip` |
| Linux | `sha256sum filename.zip` |

If the values differ, discard the ZIP. A matching checksum helps detect a damaged download. It doesn't verify who published the file.

</details>

<details>
<summary>Run from Git instead</summary>

This lets you check whether Cue can find your models. **A standard Git build can't pair with RoleCall.** For pairing, use a desktop download above.

You'll need [Git](https://git-scm.com/downloads), [Node.js 22 or later](https://nodejs.org/en/download) and [Bun 1.4.2](https://bun.sh/). Open PowerShell on Windows or Terminal on macOS or Linux.

```sh
git clone https://github.com/Vaudeville-Studios/Cue.git
cd Cue
bun install --frozen-lockfile
bun run setup
cue
```

After setup, type **`cue`** from any folder to open the desktop app. Keep the checkout in place. Setup adds a launcher to your Bun bin folder and prints its location. If your terminal can't find it, add that folder to your PATH and reopen the terminal. To remove the shortcut, delete only the printed launcher file.

After pulling changes, run `bun run setup` again from the Cue folder. To create a local package instead, run `bun run package` and look in `artifacts`. Packaging alone doesn't enable pairing.

</details>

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
