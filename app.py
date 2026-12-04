import os
from pathlib import Path

from flask import Flask, abort, send_from_directory
from waitress import serve

ROOT = Path(__file__).resolve().parent
SHELL_MODULES = Path("system/apps/system_interface/imbue/system_interface/static/_static")
app = Flask(__name__)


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
    return response


if __name__ == "__main__":
    serve(app, host="127.0.0.1", port=int(os.environ.get("CALL_PRACTICE_PORT", "8535")))
