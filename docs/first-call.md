# Your first call with Warbler

[Try the sample in a browser](https://rightfast.studio/play/warbler) if you want to see the bird work before installing anything. The conversation and replies are scripted. Your microphone stays off.

Tap the bird. Maya says the signup rate doubled, but the team only counted people who finished setup. Pin the question about how many people started. Now choose **5 min**. Would you give the new form all the credit if the two groups came from different places?

## Install the desktop app

[Download Warbler](https://github.com/rightfast/warbler/releases/latest). Both versions include English transcription and suggested questions. You can leave the assistant settings alone.

- **Apple Silicon Mac, macOS 14.2 or later** — Open the DMG, drag Warbler into Applications and launch it from there.
- **Linux x64** — Extract the archive, open a terminal in the extracted folder and run `./Warbler/Warbler`.
- **Omarchy** — For the bar widget and shortcuts, close Warbler and run `bash omarchy/install.sh` from that same folder.

## Before you start

Ask everyone on the call. Here’s one way to put it if you’re using the defaults.

> Is everyone comfortable with me using Warbler to take notes? It transcribes on my computer and saves the text here. I’ll ask again before sharing anything.

Choose the inputs you need. **Mic** hears you. **Call** picks up computer audio, including other apps. Use both for a conversation. Warbler labels the inputs separately, so everyone on the far end shares the Call label.

If you don’t want a saved transcript, turn saving off before listening. Once everyone agrees, confirm that in Warbler and choose **Start listening**.

## When something catches your ear

Tap the bird for the last minute. The suggestions give you a starting point. They can’t verify what someone said. Check names and numbers against the conversation.

| Action | Mac | Linux |
| --- | --- | --- |
| Grab 1, 2 or 5 minutes | Control + Option + 1, 2 or 5 | Ctrl + Alt + 1, 2 or 5 |
| Select a passage | Control + Option + S | Ctrl + Alt + S |
| Return to the transcript from a clip | Escape | Escape |

Choose the first and last lines for a passage. Pin a question to keep it or check it off when you’ve asked it. Scroll up to read at your own pace. **Back to live** catches you up.

## Ask an assistant

Open **Settings → Assistants** to see your options. For a local answer, start Ollama with a chat model before launching Warbler. To use ChatGPT or Claude on the web, paste the copied prompt into the chat and review it before sending. With T3 Code you can choose a thread and come back to **View reply**.

Ask permission before sharing. Choose **Ask about this clip**, then **Review the excerpt** to remove private details. This edits the outgoing request only. Check the destination each time.

Automatic OpenAI research sends every grab immediately without review. Cloud transcription sends audio throughout the meeting. Both can incur API charges. Read the [connection and privacy details](guide.md#connections) before enabling either.

## After the call

End the call and wait for confirmation if saving is on. Open **Meetings** to find the transcript, clips, pinned questions and answers. **Show file** reveals the Markdown file. Treat it like any other private meeting notes.

## If something seems off

- **You only see your own words.** Check that computer audio is selected. On Mac, check Warbler’s audio permissions in System Settings under Privacy & Security. On Linux, check the default audio output.
- **You hear an echo in the transcript.** Try headphones so the microphone doesn’t pick up the speakers.
- **Shortcuts do nothing.** Use the time buttons. On Wayland, global shortcuts depend on your desktop. On Omarchy, check that the plugin is installed.
- **Still stuck?** [Email Jamie](mailto:jamie@rightfast.studio?subject=Warbler). Include your OS, Warbler version and steps to reproduce with the sample. Leave out private meeting details.
