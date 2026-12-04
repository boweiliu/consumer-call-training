# Call Practice

A private rehearsal for calling customer service. The first scenario is a posted duplicate credit card charge. Try the whole call or start at the transfer. Read the rep’s lines or play their voice, say a reply out loud, then select what you want to say. The response follows a script, so the app doesn’t use a microphone or analyze your voice.

The choices page also accepts a new situation. On submission it saves the original description, asks the workspace chat to build the scenario, and shows the result once the chat has written it. The call map links to public issuer and CFPB guidance. The menu, dialogue, and sequence are fictional. The app does not record what the caller says in rehearsal.

## Run in Studio

The app runs from its own checkout. Install its dependencies with `uv sync --project .external_worktrees/consumer-call-training`. The workspace supervisord entry runs the app on `127.0.0.1:8535` and registers `app.toml` with the desktop. Check `/health` and open **Call Practice** in the launcher.

The bank example’s bundled audio files are in `static/audio/`. To regenerate them with the SLT voice that plays in Call Practice today, run `uv run --no-sync python generate_audio.py` from this checkout on a system with Flite installed. `static/stages.json` contains the text.

## Scenario generation

The workspace owner can submit a request to the chat named in `data/.apps/consumer-call-training/settings.json` (fields `chat_id` and `chat_url`). Installations set these locally. The app stores the source in `cases/<id>/request.json` under the same directory and never overwrites it. It calls Studio’s local chat intake with the exact chat ID. The chat is responsible for writing the result and tells the user when it is ready.

The generated scenario follows `scenario.schema.json`. Keep it small, ideally 3–5 simulated turns with a believable obstacle and a reachable finish. A typical start is an automated menu or greeting; starting in the middle is fine if the caller is rehearsing a specific moment. Each reply points to another turn ID or to `done`, and its feedback explains what the reply accomplished or left unanswered. Other useful endings include a follow-up date, a way to reconnect, or the right team. Keep the rep within what their role can plausibly do.

The coaching side has a concrete goal, a checklist of things to prepare, an opening line, one hint for every simulator turn ID, and a line to take into the real call. The coaching can explain what the rep may be checking. It should never claim to know what a real agent fears. Use imaginary account details and don’t require personal identifiers in a reply. Include source links for real procedures and label any synthesized route as fictional. Cite primary sources and never promise a favorable outcome. The app labels every generated dialogue as a rehearsal.

Run `uv run --no-sync python .external_worktrees/consumer-call-training/write_case.py <id>` from the workspace root with the JSON on stdin. The command validates references between turns and coaching before making the result visible. Generated lines use the same offline voice and stay readable if Flite isn’t installed. Never publish or copy request records into this app’s source history.

## Teaching leverage

A rehearsal teaches two things: what the representative is doing, and what the caller can ask for. Four optional additions to a scenario carry that, and a case without them behaves exactly as before.

- **`training.authority`** — the role that answers, what it can do, what it cannot, and who can. Shown before the call, because the most useful fact in a nervous call is that this person is not the one who decides.
- **`training.levers`** — up to five asks worth making on this call, each with one line of why it works.
- **`moves`** on a simulator turn — the tactic the rep is using, from the closed list in the schema, shown under their line as **Their move**.
- **`yields`** on a caller reply — what that reply asks for, from the closed list. The recap lists what the caller asked for and what else the call could have produced.

`yields` records what the caller’s move *asked for*, not what the rep granted. Asking is the part the caller controls, and the two come apart often enough that conflating them would teach the wrong lesson.

## Prepared calls

`builtin/` holds rehearsals that ship with the app, listed in `builtin/index.json` and served from `/api/prepared`. They appear on the hub under **Ready to practice** and need no chat round trip. They are content, not request records, so they belong in this checkout.

```bash
.external_worktrees/consumer-call-training/.venv/bin/python \
    .external_worktrees/consumer-call-training/check_cases.py
```

The checker validates every prepared call against `scenario.schema.json`, enforces one hint per turn and a path to the end, and reports any reply with no spoken example. A prepared call reachable by the Voice-only button needs a spoken example on every reply, or the call cannot recognize an answer.

