"""Render short English practice-call lines with the installed Flite library."""

import argparse
import ctypes
import wave
from functools import lru_cache
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Lock

_lock = Lock()
_punctuation = str.maketrans({
    "‘": "'", "’": "'", "“": '"', "”": '"', "–": ",", "—": ",", "…": "...", "\u00a0": " ",
})


@lru_cache(maxsize=1)
def _speaker():
    flite = ctypes.CDLL("libflite.so.1")
    voice_lib = ctypes.CDLL("libflite_cmu_us_slt.so.1")
    flite.flite_init.argtypes = []
    flite.flite_init.restype = ctypes.c_int
    flite.flite_init()
    register = voice_lib.register_cmu_us_slt
    register.argtypes = [ctypes.c_char_p]
    register.restype = ctypes.c_void_p
    voice = register(None)
    if not voice:
        raise RuntimeError("The offline Flite voice could not start.")
    synthesize = flite.flite_text_to_speech
    synthesize.argtypes = [ctypes.c_char_p, ctypes.c_void_p, ctypes.c_char_p]
    synthesize.restype = ctypes.c_float
    return synthesize, voice, voice_lib


def write_wav(text: str, output: Path) -> float:
    """Render a line with Flite's classic American English SLT voice."""
    with _lock:
        synthesize, voice, _voice_lib = _speaker()
        duration = synthesize(text.translate(_punctuation).encode(), voice, str(output).encode())
    if duration <= 0:
        raise RuntimeError("No audio was produced.")
    try:
        with wave.open(str(output), "rb") as audio:
            if not audio.getnframes():
                raise RuntimeError("No audio was produced.")
    except (wave.Error, EOFError) as error:
        raise RuntimeError("Flite returned invalid audio.") from error
    return duration


def render_wav(text: str) -> bytes:
    """Return one WAV for playback without retaining a copy on disk."""
    with TemporaryDirectory(prefix="call-practice-voice-") as directory:
        output = Path(directory) / "line.wav"
        write_wav(text, output)
        return output.read_bytes()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("text")
    args = parser.parse_args()
    duration = write_wav(args.text, args.output)
    print(f"{duration:.2f} seconds of audio")


if __name__ == "__main__":
    main()
