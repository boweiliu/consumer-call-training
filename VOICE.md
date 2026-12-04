# Voice practice

Guided practice exposes the dialogue, call stages, suggested replies, and notes. Voice-only practice plays the rep automatically and uses the caller’s spoken replies. Tap Speak to record and Done speaking to submit. Hang up whenever you want. The recap shows coaching and, under What was said, the rep’s lines and the transcription. The app does not save the recording or transcript.

The rep uses Moonshine Voice with the Kokoro Heart voice. Moonshine Tiny recognizes English replies. Both run locally on the workspace. Replies follow the scenario’s branches rather than an unrestricted conversation. When no reply matches, ask the learner to rephrase. Scenario authors can include distinct `spoken_examples` for alternative wording.

After installing the app dependencies, download the models once from the workspace root:

```bash
.external_worktrees/consumer-call-training/.venv/bin/moonshine-voice download --tts --language en_us --voice kokoro_af_heart --root data/.state/consumer-call-training/moonshine/tts
.external_worktrees/consumer-call-training/.venv/bin/moonshine-voice download --stt --language en --model-arch 0 --root data/.state/consumer-call-training/moonshine/stt
```

The browser needs microphone permission on the app’s origin. The Studio shell grants its app frame permission to request it through `uses_microphone = true`. Guided practice does not ask for microphone access.
