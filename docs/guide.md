# Using Warbler

Preparation downloads the pinned [whisper.cpp](https://github.com/ggml-org/whisper.cpp/tree/v1.8.3) source and [Base.en and Small.en Q5 weights](https://huggingface.co/ggerganov/whisper.cpp), verifies the digests and builds a local recognizer. Look in .local/warbler/releases at repository root. Use a target-native build for testing and release. Native Mac builds are signed ad hoc for local testing.

- **Linux x64** · Run `node tests/desktop.mjs` in this directory on a graphical session with X11 or XWayland. It uses the upstream speech sample in place of both inputs. The app reads the default microphone and default output monitor through parec. Headphones help prevent duplicate lines. System shortcut availability varies by [Wayland compositor and portal](https://www.electronjs.org/docs/latest/api/global-shortcut).
- **Omarchy** · Run `bash omarchy/install.sh` after the Linux build. It installs the app under ~/.local/share/rightfast, adds ~/.local/bin/warbler, and puts rightfast.warbler on the right side of the bar. The installer backs up bindings before adding a Lua import. Ctrl + Alt + 1, 2, 5 and S are global bindings. The plugin reads idle, local or research from ~/.local/state/warbler/status. It receives no transcript. Click the bar bird to open, then use its popup while recording. With Warbler closed, run `node tests/desktop.mjs --omarchy` after installation to exercise a fixture call, the launcher, bar status and pinned collapse/restore geometry. On Wayland the panel uses software rendering to avoid Chromium’s Vulkan probe. To detach, remove the rightfast.warbler entry from bar.layout.right in ~/.config/omarchy/shell.json, remove the hypr.warbler require line in ~/.config/hypr/bindings.lua, reload and check Hyprland. Keep meeting files unless you intend to discard them.
- **Apple Silicon Mac** · Target macOS 14.2 or later. Run `node tests/mac.mjs` to check launch and a recorded speech fixture without opening live inputs. The mic uses a 16 kHz audio worklet and system sound uses [AudioTee](https://github.com/makeusabrew/audiotee) with Core Audio taps. Test permissions, a muted source, full-screen Spaces and Control + Option shortcuts on the actual hardware before a beta.

Run `node tests/speech.mjs` from this directory after preparation. It uses the bundled JFK sample to compare fresh processes with a single listener and checks silence, successive speakers and failure recovery. The listener loads once per call and reads length-prefixed PCM on a pipe. After the final audio drains it exits. A crash or timeout retries the pending audio through whisper-cli and uses that slower path for the rest of the call.

## In a call

Obtain agreement first. The app captures all system audio, including unrelated sounds. It distinguishes Mic from Call, not individual remote participants. The local English recognizer checks for 300 ms of quiet after 1.5 seconds, caps a chunk at five seconds and flushes pending audio on grab. Background noise may keep the pause detector from firing. Clip boundaries are approximate. Speech can be wrong, particularly with cross-talk or noise. No raw audio is written by the app.

Grab with the bird, the time buttons, or Ctrl + Alt + 1, 2 or 5. Use Ctrl + Alt + S and choose two lines for a custom span. Click a single line for one utterance. Only one research request runs at a time.

Choose **Back to call** to keep reading while a reply is on its way. **View reply** opens the matching clip. Escape backs out one step at a time. Scroll up to pause following new speech, then choose **Back to live** to catch up. Pinned questions appear in the call record.

## Connections

Leave **Transcription** on Whisper for local speech recognition. To try cloud transcription, open **Settings → Assistants → API keys** before the call, save an API key and return to setup. Choose ElevenLabs, Deepgram or OpenAI and ask everyone again. This shares speech throughout the call, including other sounds on the selected inputs. Provider charges and retention policies apply. Stop listening to end capture. Final buffered phrases may finish sending as the call ends.

ElevenLabs Scribe uses a separate WebSocket for each input and commits complete phrases. Deepgram and OpenAI receive short WAV requests. These are phrase-level transcripts. A provider error stops transcription. Warbler never retries with a different service. Start a new meeting to return to local transcription.

Warbler uses Electron safeStorage for credentials when the OS key store is available. With no supported keyring, new credentials last only until quit. Removing a saved key here does not revoke it at the provider. Remove any launch environment key separately.

## Questions and research

Grab a clip, select **Ask about this clip**, choose a question or write your own, then open **Review the excerpt** to trim the text before sending. Edits apply to this request, leaving the original transcript and clip in the meeting record. Warbler remembers your last destination and preset. Check the recipient before each send.

- **Continue with ChatGPT** opens browser sign-in for the [OpenAI plan preview](https://developers.openai.com/siwc/token-sharing-open-source). Load the available models and pick one for answers. Eligibility and usage limits apply. Sign-in does not cover audio. OpenAI and Anthropic API keys are separate paid options.
- **Codex CLI** and **OpenCode** use installed executables and their existing configuration. Sign in separately first. Warbler passes the excerpt through standard input in a temporary directory. It requests read-only Codex execution and denies OpenCode tools through configuration. Check your agent version, plugins, history and provider before sharing. Treat any external agent as capable of retaining text or acting on it.
- For a trusted custom program, set WARBLER_AGENT to an absolute executable path at launch. It receives the prompt on standard input. Return a short answer on standard output with two follow-up lines beginning with `Q:`. The program runs with your user permissions.

- Warbler starts with two keyword-based questions. They need no account or model download beyond bundled speech recognition. They do not check facts.
- Start [Ollama](https://docs.ollama.com/api/chat) with a local chat model before launching Warbler to use it for answers. Warbler lists installed models on the loopback API and filters out remote entries. Choose a model that supports structured replies. Only the selected text goes to the local server. No browsing. Check the server configuration before using sensitive material.
- ChatGPT and Claude web handoffs copy the prompt and open a blank chat. ChatGPT Desktop is available on Mac. Claude Desktop needs a registered app handler. Review before pasting and sending. Clipboard history can retain excerpts. The optional Claude prefill includes the prompt in an app URL that may appear in logs. Long drafts fall back to copy and open. Paste replies into **Add an answer** while listening.
- For optional research, save an OpenAI key in Settings → Assistants or supply OPENAI_API_KEY to the desktop process at launch and choose OpenAI. Never embed it in a website or release bundle. WARBLER_MODEL overrides the default. Each grab in that mode sends text immediately and may incur cost. [OpenAI web search](https://developers.openai.com/api/docs/guides/tools-web-search) may use information from the clip in searches. Provider processing is separate from local retention.

## Ask T3 Code

Use the desktop app with the T3 CLI installed locally and the T3 server running. Open a dedicated conversation in an isolated project first. Prefer an agent without tool access. The CLI cannot switch tools off for a single turn. The selected thread keeps its permissions and history, including access to its project. Avoid full-access coding threads. Your existing provider may charge for the turn.

While listening, grab a clip, select **Ask about this clip** and choose **T3 Code** under Destination. Choose the local project folder, pick an idle thread, review the text and remove anything private. **Send excerpt to T3** submits that text along with instructions for a short answer and two questions. The original local transcript is unchanged. Hotkeys alone never send to T3. The reply is matched to the original clip even if another clip arrives.

After a successful reply Warbler remembers the project and thread. Warbler checks that the thread is still idle and unchanged, then uses `t3 thread send` with stdin and structured output. No thread is created automatically. A timeout stops waiting after a minute. It cannot recall the message or stop work in T3. Check the thread before retrying. Keep the panel open until the reply arrives if you want it saved.

End the call and wait for the saved confirmation. Show file reveals a plain Markdown record in the app’s user data Meetings folder. It contains the transcript, clips, questions, pins and answers. Delete the file to remove it. The interrupted record contains the last completed transcript and clip changes. Unprocessed speech may be lost. In Settings choose mic, computer or both, shortcut handling, Fast or Precise, and whether to save. Disabling saving also disables recovery. Open Meetings to search saved text, reopen a record or confirm deletion. The desktop app does not sync files. Keep recordings and exports out of Git.

Run `node tests/rehearsal.mjs` here to generate five offline speech examples with macOS say or Linux espeak-ng and ffmpeg. Compare the printed target results before changing models.

## Restore an Omarchy installation

Close Warbler. From the unpacked archive, run `bash omarchy/rollback.sh PATH` with the exact backup directory printed during upgrade. Reopen Warbler and check your shortcuts. The installation backup contains the previous app and plugin, not your meeting records.

## Speech rehearsal

On one Linux x64 workstation, Fast took 372 ms at the median and Precise took 1,260 ms. Both recognized four of the five target phrases generated by espeak-ng. Both missed the names Maya and Ben. These are processing times for short synthetic utterances. They exclude live audio buffering and any research request. This is too little data to estimate accuracy on a real meeting.

## Updates

Starting with the first updater-enabled build, open Settings to check for updates or turn off automatic checks. With checks on, Warbler asks GitHub for the latest stable release 15 seconds after launch and every six hours while idle. GitHub receives normal download information including your IP address. No meeting content, credentials or device identifier goes into these requests.

On Apple Silicon, copy Warbler into Applications before opening it. On Omarchy, use the plugin installer. Both download available updates in the background. Choose **Restart and update** between calls. macOS can also finish a staged update when you quit. Other Linux installations get a link to download the release. If you’re on 0.5.0 or earlier, install the next release manually once.
