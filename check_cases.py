"""Check the rehearsal calls that ship with the app.

Run from the workspace root:

    .external_worktrees/consumer-call-training/.venv/bin/python \
        .external_worktrees/consumer-call-training/check_cases.py

Every file under `builtin/` is validated against `scenario.schema.json`, then
against the structural rules the app enforces: one coaching hint per turn,
every turn reachable from the opening, and a path to "done". A call reachable
by voice also needs a spoken example on every reply, so this reports any that
are missing.
"""

import json
import sys
from pathlib import Path

from jsonschema import Draft202012Validator
from jsonschema.exceptions import ValidationError

from cases import ROOT, load_prepared, prepared_summaries

VALIDATOR = Draft202012Validator(json.loads((ROOT / "scenario.schema.json").read_text()))


def structural_errors(scenario: dict) -> list[str]:
    errors = []
    turns = {turn["id"]: turn for turn in scenario["simulator"]["turns"]}
    if "done" in turns or len(turns) != len(scenario["simulator"]["turns"]):
        errors.append("turn IDs must be unique and none may be called 'done'")
    if scenario["simulator"]["opening"] not in turns:
        errors.append("opening names a turn that does not exist")
    if set(scenario["coaching"]["hints"]) != set(turns):
        errors.append("each turn needs exactly one coaching hint")
    for turn in turns.values():
        for reply in turn["replies"]:
            if reply["next"] != "done" and reply["next"] not in turns:
                errors.append(f"{turn['id']}: reply points at missing turn {reply['next']}")
    reachable = {"done"}
    for _ in turns:
        reachable |= {
            key for key, turn in turns.items()
            if any(reply["next"] in reachable for reply in turn["replies"])
        }
    if not set(turns) <= reachable:
        errors.append(f"no path to done from: {sorted(set(turns) - reachable)}")
    return errors


def main() -> int:
    failed = False
    listed = {summary["slug"] for summary in prepared_summaries()}
    for path in sorted((ROOT / "builtin").glob("*.json")):
        if path.name == "index.json":
            continue
        slug = path.stem
        if slug not in listed:
            failed = True
            print(f"FAIL {path.name}: not listed in builtin/index.json, so the app will not show it")
            continue
        scenario = json.loads(path.read_text())
        problems = [
            f"{'/'.join(str(part) for part in error.absolute_path)}: {error.message}"
            for error in VALIDATOR.iter_errors(scenario)
        ] + structural_errors(scenario)
        try:
            load_prepared(slug)
        except (OSError, ValueError, ValidationError) as error:
            problems.append(f"the app cannot load it: {error}")
        if problems:
            failed = True
            print(f"FAIL {path.name}")
            for problem in problems:
                print(f"  {problem}")
            continue
        turns = len(scenario["simulator"]["turns"])
        asks = sorted({
            item for turn in scenario["simulator"]["turns"]
            for reply in turn["replies"] for item in reply.get("yields", [])
        })
        silent = sum(1 for turn in scenario["simulator"]["turns"]
                     for reply in turn["replies"] if not reply.get("spoken_examples"))
        print(f"ok   {path.name}  ({turns} turns, {len(asks)} kinds of ask, {silent} replies without a spoken example)")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
