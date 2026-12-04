"""The landing page for Call Practice.

Serves the marketing page: what the rehearsal is for, the sample call flow with
its real audio, and a link into the practice app itself. It reads the practice
app's address from the desktop's own inventory over HTTP, so the link is right
whether the workspace is reached from inside the container or through a share.
"""

import json
import os
from pathlib import Path
from urllib.request import urlopen

from flask import Flask, abort, jsonify, send_from_directory
from waitress import serve

ROOT = Path(__file__).resolve().parent
REPO = ROOT.parent
SHELL_URL = os.environ.get("CALL_TRAINING_SHELL_URL", "http://127.0.0.1:8000")
SHELL_MODULES = Path("system/apps/system_interface/imbue/system_interface/static/_static")
PRACTICE_APP = "consumer-call-training"
AUDIO = REPO / "static" / "audio"

app = Flask(__name__, static_folder=str(ROOT / "static"), static_url_path="/static")


def practice_link() -> str | None:
    """The practice app's address, as the desktop hands it out."""
    try:
        with urlopen(f"{SHELL_URL}/api/inventory", timeout=2) as answer:
            inventory = json.load(answer)
    except Exception:
        return None
    for entry in inventory.get("apps", []):
        if entry.get("name") != PRACTICE_APP:
            continue
        if entry.get("share_url"):
            return entry["share_url"]
        label = entry.get("label") or PRACTICE_APP
        return f"http://{label}.localhost/"
    return None


@app.get("/")
def home():
    page = (ROOT / "static" / "index.html").read_text(encoding="utf-8")
    return page.replace("{{PRACTICE}}", practice_link() or "#flow")


@app.get("/health")
def health():
    return {"ok": True}


@app.get("/icon.svg")
def icon():
    return send_from_directory(ROOT, "icon.svg")


@app.get("/api/links")
def links():
    return jsonify({"practice": practice_link()})


@app.get("/audio/<name>")
def audio(name):
    if not name.endswith(".wav") or "/" in name:
        abort(404)
    return send_from_directory(AUDIO, name)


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
    return response


if __name__ == "__main__":
    serve(
        app,
        host="127.0.0.1",
        port=int(os.environ.get("CALL_TRAINING_LANDING_PORT", "8536")),
    )
