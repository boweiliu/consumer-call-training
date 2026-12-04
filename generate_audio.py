import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
STATIC = ROOT / "static"


if __name__ == "__main__":
    audio = STATIC / "audio"
    audio.mkdir(exist_ok=True)
    for key, scene in json.loads((STATIC / "stages.json").read_text()).items():
        subprocess.run(
            [sys.executable, ROOT / "render_voice.py", audio / f"{key}.wav", scene["prompt"]],
            check=True,
        )
