# Call Practice

A private rehearsal for calling customer service. The first scenario is a posted duplicate credit card charge. Try the whole call or start at the transfer. Read the rep’s lines or play their voice, say a reply out loud, then select what you want to say. The response follows a script, so the app doesn’t use a microphone or analyze your voice.

The choices page also accepts a new situation. On submission it saves the original description, asks the workspace chat to build the scenario, and shows the result once the chat has written it. The call map links to public issuer and CFPB guidance. The menu, dialogue, and sequence are fictional. The app does not record what the caller says in rehearsal.

## Two windows

**Call Practice** (`app.py`, port 8535) is the rehearsal itself. **Call Training** (`landing/`, port 8536) is the page in front of it: what the rehearsal is for, the sample call flow with the same audio, and the lines worth keeping. It links into the practice app by reading that app's address from the desktop's inventory at `http://127.0.0.1:8000/api/inventory`, so the link is right both inside the container and through a share.

## Run in Studio

The app runs from its own checkout. Install its dependencies with `uv sync --project .external_worktrees/consumer-call-training`. The workspace supervisord entry runs the app on `127.0.0.1:8535` and registers `app.toml` with the desktop. Check `/health` and open **Call Practice** in the launcher.

The bank example’s bundled audio files are in `static/audio/`. To regenerate them with the SLT voice that plays in Call Practice today, run `uv run --no-sync python generate_audio.py` from this checkout on a system with Flite installed. `static/stages.json` contains the text.

## Scenario generation

The workspace owner can submit a request to the chat named in `data/.apps/consumer-call-training/settings.json` (fields `chat_id` and `chat_url`). Installations set these locally. The app stores the source in `cases/<id>/request.json` under the same directory and never overwrites it. It calls Studio’s local chat intake with the exact chat ID. The chat is responsible for writing the result and tells the user when it is ready.

The generated scenario follows `scenario.schema.json`. Keep it small, ideally 3–5 simulated turns with a believable obstacle and a reachable finish. A typical start is an automated menu or greeting; starting in the middle is fine if the caller is rehearsing a specific moment. Each reply points to another turn ID or to `done`, and its feedback explains what the reply accomplished or left unanswered. Other useful endings include a follow-up date, a way to reconnect, or the right team. Keep the rep within what their role can plausibly do.

The coaching side has a concrete goal, a checklist of things to prepare, an opening line, one hint for every simulator turn ID, and a line to take into the real call. The coaching can explain what the rep may be checking. It should never claim to know what a real agent fears. Use imaginary account details and don’t require personal identifiers in a reply. Include source links for real procedures and label any synthesized route as fictional. Cite primary sources and never promise a favorable outcome. The app labels every generated dialogue as a rehearsal.

Run `uv run --no-sync python .external_worktrees/consumer-call-training/write_case.py <id>` from the workspace root with the JSON on stdin. The command validates references between turns and coaching before making the result visible. Generated lines use the same offline voice and stay readable if Flite isn’t installed. Never publish or copy request records into this app’s source history.

The landing page serves those same audio files at `/audio/<name>.wav` and has no state of its own. Its supervisord entry is `system/supervisord.conf.d/call-training-landing.conf` in the workspace, running `landing/server.py` with this checkout's venv.
