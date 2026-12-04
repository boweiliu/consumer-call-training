# Voice practice

Guided practice exposes the dialogue, call stages, suggested replies, and notes. Voice-only practice plays the rep automatically and uses the caller’s spoken replies. Tap Speak to record and Done speaking to submit. Hang up whenever you want. The recap shows coaching and, under What was said, the rep’s lines and the transcription. The app does not save the recording or transcript.

The rep uses Flite's classic American English SLT voice. Moonshine Tiny recognizes English replies. Both run locally and the conversation follows the scenario's script. When no reply matches, the app asks the learner to rephrase. Scenario authors can include distinct `spoken_examples` for alternative wording.

Playback uses the installed Flite libraries (`libflite1` on Debian or Ubuntu). After installing the app dependencies, download the speech recognition model once from the workspace root:

```bash
.external_worktrees/consumer-call-training/.venv/bin/moonshine-voice download --stt --language en --model-arch 0 --root data/.state/consumer-call-training/moonshine/stt
```

The browser needs microphone permission on the app’s origin. The Studio shell grants its app frame permission to request it through `uses_microphone = true`. Guided practice does not ask for microphone access.
