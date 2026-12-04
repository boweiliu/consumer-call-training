"""Validate a generated scenario and make it available in Call Practice."""

import argparse
import json
import sys

from jsonschema.exceptions import ValidationError

from cases import CASE_ID, DEFAULT_DATA, atomic_json, validate_case


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("case_id")
    args = parser.parse_args()
    if not CASE_ID.fullmatch(args.case_id):
        parser.error("Use a Call Practice request ID.")
    case_dir = DEFAULT_DATA / "cases" / args.case_id
    if not (case_dir / "request.json").is_file():
        parser.error("That request does not exist.")
    try:
        scenario = validate_case(json.load(sys.stdin))
    except (ValueError, ValidationError) as error:
        parser.error(str(error.message if isinstance(error, ValidationError) else error))
    atomic_json(case_dir / "scenario.json", scenario)
    print(f"Call Practice scenario {args.case_id} is ready.")
