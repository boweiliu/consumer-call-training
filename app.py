import io
import json
import os
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlsplit
from urllib.request import Request, urlopen

from flask import Flask, abort, request, send_file, send_from_directory
from jsonschema.exceptions import ValidationError
from moonshine_voice.errors import MoonshineError

from cases import (
    CASE_ID, DEFAULT_DATA, STARTERS, atomic_json, build_prompt, load_prepared,
    prepared_summaries, read_json, validate_case,
)
import voice

ROOT = Path(__file__).resolve().parent
SHELL_MODULES = Path("system/apps/system_interface/imbue/system_interface/static/_static")
app = Flask(__name__)
app.config.update(
    CASE_DATA=Path(os.environ.get("CALL_PRACTICE_DATA_DIR", DEFAULT_DATA)),
    CASE_CHAT_ENABLED=os.environ.get("CALL_PRACTICE_ENABLE_CHAT", "1") == "1",
    MAX_CONTENT_LENGTH=16_384,
)


def owner_only() -> None:
    if request.headers.get("Sec-Fetch-Site") not in (None, "same-origin", "none"):
        abort(403)
    if raw := request.headers.get("X-Imbue-Identity"):
        try:
            identity = json.loads(raw)
        except ValueError:
            abort(403)
        if not isinstance(identity, dict) or identity.get("owner") is not True:
            abort(403)
        return
    host = urlsplit("//" + request.host).hostname or ""
    if request.remote_addr not in ("127.0.0.1", "::1") or not (
        host in ("127.0.0.1", "::1", "localhost") or host.endswith(".localhost")
    ):
        abort(403)


def settings() -> dict:
    data = app.config["CASE_DATA"]
    try:
        value = read_json(data / "settings.json")
    except (OSError, ValueError):
        return {}
    return value if isinstance(value, dict) else {}


def send_to_chat(chat_id: str, message: str) -> None:
    body = {"target": "chat", "chat_id": chat_id, "message": message, "is_delivery_awaited": True}
    headers = {"Content-Type": "application/json"}
    if identity := request.headers.get("X-Imbue-Identity"):
        headers["X-Imbue-Identity"] = identity
    outgoing = Request("http://127.0.0.1:8010/api/chats/intake", json.dumps(body).encode(), headers, method="POST")
    with urlopen(outgoing, timeout=12) as result:
        url = urlsplit(json.load(result)["path"])
        if parse_qs(url.query) != {"chat": [chat_id]}:
            raise ValueError("The request was not delivered to the configured chat.")


def case_path(case_id: str) -> Path:
    if not CASE_ID.fullmatch(case_id):
        abort(404)
    return app.config["CASE_DATA"] / "cases" / case_id


def load_case_output(directory: Path):
    return validate_case(read_json(directory / "scenario.json"))


def case_status(directory: Path) -> dict:
    try:
        original = read_json(directory / "request.json")
    except FileNotFoundError:
        abort(404)
    filename = directory / "scenario.json"
    scenario = None
    if filename.exists():
        try:
            scenario = load_case_output(directory)
            status = "ready"
        except (OSError, ValueError, ValidationError):
            status = "invalid"
    else:
        try:
            status = read_json(directory / "delivery.json")["status"]
        except FileNotFoundError:
            status = "pending"
    configuration = settings()
    link = configuration.get("chat_url", "")
    return {
        "id": directory.name,
        "status": status,
        "request": original,
        "scenario": scenario,
        "chat_url": link if isinstance(link, str) and link.startswith(("https://", "http://localhost:")) else "",
    }


@app.post("/api/cases")
def create_case():
    """Save a call situation and ask the connected chat to prepare the rehearsal."""
    owner_only()
    if not app.config["CASE_CHAT_ENABLED"]:
        return {"error": "Chat submission is disabled in this preview."}, 503
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        return {"error": "Choose a situation or describe your call first."}, 400
    case_id, starter, description = (body.get(key) for key in ("id", "starter", "description"))
    if not isinstance(case_id, str) or not CASE_ID.fullmatch(case_id):
        return {"error": "Couldn’t save this request. Reload the page and try again."}, 400
    if not isinstance(description, str) or not description.strip() or len(description) > 1600:
        return {"error": "Enter a description between 1 and 1,600 characters."}, 400
    if starter is not None and (not isinstance(starter, str) or STARTERS.get(starter) != description):
        return {"error": "Choose an available situation or type your own."}, 400
    chat_id = settings().get("chat_id")
    if not isinstance(chat_id, str) or not chat_id:
        return {"error": "This app hasn’t been connected to a chat yet."}, 503
    directory = case_path(case_id)
    directory.parent.mkdir(parents=True, mode=0o700, exist_ok=True)
    try:
        directory.mkdir(mode=0o700)
    except FileExistsError:
        if not (directory / "request.json").exists():
            return {"error": "This request is already being saved. Try again in a moment."}, 409
        previous = case_status(directory)
        if previous["request"]["description"] != description or previous["request"]["starter"] != starter:
            return {"error": "This request ID already belongs to a different situation."}, 409
        return previous
    atomic_json(directory / "request.json", {
        "description": description,
        "starter": starter,
        "requested_at": datetime.now(timezone.utc).isoformat(),
        "source": "Call Practice choices page",
    })
    try:
        app.config.get("CASE_DISPATCH", send_to_chat)(chat_id, build_prompt(case_id))
    except (OSError, ValueError, KeyError) as error:
        app.logger.warning("The chat did not confirm delivery for case %s (%s)", case_id, type(error).__name__)
        atomic_json(directory / "delivery.json", {"status": "unconfirmed"})
    else:
        atomic_json(directory / "delivery.json", {"status": "submitted"})
    return case_status(directory), 202


@app.get("/api/cases/<case_id>")
def get_case(case_id: str):
    """Check progress or read both sides of a completed rehearsal."""
    owner_only()
    return case_status(case_path(case_id))


@app.get("/api/cases/<case_id>/voice/<turn_id>")
def case_voice(case_id: str, turn_id: str):
    """Read one simulated rep line with the offline practice voice."""
    owner_only()
    try:
        scenario = load_case_output(case_path(case_id))
    except (OSError, ValueError, ValidationError):
        abort(404)
    line = next((turn["line"] for turn in scenario["simulator"]["turns"] if turn["id"] == turn_id), None)
    if line is None:
        abort(404)
    return voice_reply(line)


def voice_reply(line: str):
    try:
        return send_file(io.BytesIO(voice.speak(line)), mimetype="audio/wav")
    except (OSError, RuntimeError, ValueError, MoonshineError):
        app.logger.exception("Could not synthesize a practice line")
        abort(503)


@app.get("/api/prepared")
def prepared_calls():
    """List the rehearsal calls that ship with the app."""
    owner_only()
    return {"cases": prepared_summaries()}


@app.get("/api/prepared/<slug>")
def prepared_case(slug: str):
    """Read one shipping rehearsal, both the simulated rep and the caller's coaching."""
    owner_only()
    entry = next((item for item in prepared_summaries() if item["slug"] == slug), None)
    if entry is None:
        abort(404)
    return {
        "id": slug,
        "kind": "prepared",
        "status": "ready",
        "scenario": load_prepared(slug),
        "request": {
            "description": entry["description"],
            "starter": None,
            "source": "A rehearsal that ships with the app",
        },
        "chat_url": "",
    }


@app.get("/api/prepared/<slug>/voice/<turn_id>")
def prepared_voice(slug: str, turn_id: str):
    """Read one simulated rep line from a shipping rehearsal."""
    owner_only()
    try:
        scenario = load_prepared(slug)
    except (OSError, ValueError, ValidationError):
        abort(404)
    line = next((turn["line"] for turn in scenario["simulator"]["turns"] if turn["id"] == turn_id), None)
    if line is None:
        abort(404)
    return voice_reply(line)


@app.get("/api/voice/bank/<turn_id>")
def bank_voice(turn_id: str):
    """Play one line of the bank rehearsal."""
    if turn_id == "closing":
        return voice_reply("Thanks for calling. Take care.")
    scene = read_json(ROOT / "static" / "stages.json").get(turn_id)
    if scene is None:
        abort(404)
    return voice_reply(scene["prompt"])


@app.post("/api/voice/transcribe")
def transcribe_reply():
    """Transcribe one recording on this workspace without storing it."""
    owner_only()
    request.max_content_length = 2_000_000
    if request.mimetype != "audio/wav":
        return {"error": "Unsupported recording format."}, 415
    try:
        return {"text": voice.listen(request.get_data(cache=False))}
    except ValueError as error:
        return {"error": str(error)}, 400
    except (RuntimeError, OSError, MoonshineError):
        app.logger.exception("Could not recognize speech")
        return {"error": "Speech recognition is unavailable. Try again, or switch to guided practice."}, 503


@app.get("/")
def home():
    return app.send_static_file("index.html")


@app.get("/health")
def health():
    return {"ok": True}


@app.get("/icon.svg")
def icon():
    return send_from_directory(ROOT, "icon.svg")


@app.get("/_static/<name>")
def shell_module(name):
    if name not in {"app_contract.js", "context_menu.js"}:
        abort(404)
    return send_from_directory(SHELL_MODULES.resolve(), name)


@app.after_request
def headers(response):
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; base-uri 'none'; object-src 'none'; form-action 'none'"
    )
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    if request.path.startswith(("/api/cases", "/api/voice")):
        response.headers["Cache-Control"] = "no-store"
    return response


if __name__ == "__main__":
    from waitress import serve

    serve(app, host="127.0.0.1", port=int(os.environ.get("CALL_PRACTICE_PORT", "8535")))
