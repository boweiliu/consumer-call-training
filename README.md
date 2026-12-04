# Call Practice

A private rehearsal for calling customer service. The first scenario is a posted duplicate credit card charge. Try the whole call or start at the transfer. Read the rep’s lines or play their voice, say a reply out loud, then select what you want to say. The response follows a script, so the app doesn’t use a microphone or analyze your voice.

The call map links to public issuer and CFPB guidance. The menu, dialogue, and sequence are fictional. The browser remembers which exercise was last completed on that device. The app does not save what the caller says.

## Run in Studio

The app runs from its own checkout. Install its dependencies with `uv sync --project .external_worktrees/consumer-call-training`. The workspace supervisord entry runs the app on `127.0.0.1:8535` and registers `app.toml` with the desktop. Check `/health` and open **Call Practice** in the launcher.

The audio files in `static/audio/` ship with the app, so the running service does not need Flite. To regenerate them on a system with Flite's KAL16 voice, run `uv run --no-sync python generate_audio.py` from this checkout. `static/stages.json` contains the exact text that is rendered.
