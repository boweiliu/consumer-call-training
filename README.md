# Call Practice

A private rehearsal for calling customer service. The first scenario is a posted duplicate credit card charge. Try the whole call or start at the transfer. Read the rep’s lines or play their voice, say a reply out loud, then select what you want to say. The response follows a script, so the app doesn’t use a microphone or analyze your voice.

The call map links to public issuer and CFPB guidance. The menu, dialogue, and sequence are fictional. The browser remembers which exercise was last completed on that device. The app does not save what the caller says.

## Two windows

**Call Practice** (`app.py`, port 8535) is the rehearsal itself. **Call Training** (`landing/`, port 8536) is the page in front of it: what the rehearsal is for, the sample call flow with the same audio, and the lines worth keeping. It links into the practice app by reading that app's address from the desktop's inventory at `http://127.0.0.1:8000/api/inventory`, so the link is right both inside the container and through a share.

## Run in Studio

The app runs from its own checkout. Install its dependencies with `uv sync --project .external_worktrees/consumer-call-training`. The workspace supervisord entry runs the app on `127.0.0.1:8535` and registers `app.toml` with the desktop. Check `/health` and open **Call Practice** in the launcher.

The audio files in `static/audio/` ship with the app, so the running service does not need Flite. To regenerate them on a system with Flite's KAL16 voice, run `uv run --no-sync python generate_audio.py` from this checkout. `static/stages.json` contains the exact text that is rendered.

The landing page serves those same audio files at `/audio/<name>.wav` and has no state of its own. Its supervisord entry is `system/supervisord.conf.d/call-training-landing.conf` in the workspace, running `landing/server.py` with this checkout's venv.
