![Warbler. What would you ask while everyone’s still on the call?](docs/banner.png)

# Warbler

Someone says the signup rate doubled. You’re still thinking about who counted as a signup when the conversation moves on.

Tap the bird. Warbler pulls up the last minute of your call and gives you two questions you can ask while everyone’s still there.

**[Mac and Linux downloads](https://github.com/rightfast/warbler/releases/latest)** · [Try the sample call](https://rightfast.studio/play/warbler) · [First-call guide](docs/first-call.md) · [How it works](https://rightfast.studio/warbler) · [Release history](https://github.com/rightfast/warbler/releases)

The sample uses a scripted conversation. Your microphone stays off.

## On a call

Warbler floats above your meeting on macOS and Linux. Ask everyone first. Choose your microphone, computer audio or both. Computer audio includes anything else playing on the same output.

| Grab | Mac | Linux |
| --- | --- | --- |
| Last 1, 2 or 5 minutes | Control + Option + 1, 2 or 5 | Ctrl + Alt + 1, 2 or 5 |
| Pick lines | Control + Option + S | Ctrl + Alt + S |

Pin a question for later or check it off as you go. On Omarchy, the bird also lives in your bar. Wayland shortcuts depend on your compositor.

<details>
<summary>Watch the bird bring back a question (4 seconds)</summary>

![A five-minute grab highlights the transcript while the bird takes off and returns with questions.](docs/sample.gif)

</details>

## What leaves your computer?

By default, English speech recognition runs on your device with whisper.cpp. Choosing ElevenLabs, Deepgram or OpenAI for transcription sends speech from the selected inputs to that service throughout the call. Warbler doesn’t save call audio to disk. If you enable clip rechecking, it holds up to five minutes of audio in memory during the call. It saves the transcript and clips locally as plain Markdown by default. Turn saving off before the call to skip that record.

The two suggested questions come from simple rules. They can’t verify a claim. Review a clip and ask a connected assistant, or copy it into ChatGPT or Claude. You can also choose automatic answers from Ollama or OpenAI before the call. In automatic OpenAI mode every grab immediately sends the selected text to OpenAI and may cost money. [Read the guide](docs/guide.md) before connecting an assistant.

## Install Warbler

For Linux, [download the archive and follow the installation steps](https://github.com/rightfast/warbler/releases/latest). On Apple Silicon (macOS 14.2+), open the DMG and drag Warbler into Applications.

Version 0.6.0 adds update checks. If you have 0.5.0 or earlier, install the latest download once. [What changed and what we’re testing](CHANGELOG.md) · [Tell us where you got stuck](https://github.com/rightfast/warbler/issues/new?template=first-call.md)

## Build from source

To build from source, start on Apple Silicon with macOS 14.2+ and Xcode command line tools, or x64 Linux with a C++ compiler, PulseAudio utilities and a graphical session. Install Node 24+, Bun 1.4.5, CMake, curl, shasum and Git. Linux speech rehearsals also need espeak-ng and ffmpeg.

```sh
git clone https://github.com/rightfast/warbler.git
cd warbler
bun install --frozen-lockfile
bun run check
bun run test
bun run package
```

The first build downloads Electron, pinned speech recognition source and two English models. Find the local preview and checksum in `.local/packages/`. Mac previews are signed ad hoc for local tests. On Linux unpack the archive and run `./Warbler/Warbler`. For Omarchy read the [installation and rollback notes](docs/guide.md) first.

Run `bun run sample` for the browser demo. For a keyboard, mobile and reduced-motion check, install Chromium with `bunx playwright install chromium` and run `node tests/sample.mjs`.

Run `node tests/rehearsal.mjs` to time five synthetic speech examples in both modes. The script reports median processing time and checks for target phrases. Real calls with overlapping voices can be harder. Double-check names and numbers.

[Contribute](CONTRIBUTING.md) · [Report a security issue](SECURITY.md) · [Release process](docs/release.md)

Made in Birmingham, Alabama by [Right Fast Studio](https://rightfast.studio). Code under [Apache 2.0](LICENSE). See [NOTICE](NOTICE) for artwork and branding.
