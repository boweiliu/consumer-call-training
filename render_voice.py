"""Render short English practice-call lines with the installed Flite library."""

import argparse
import ctypes
import wave
from pathlib import Path


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("text")
    args = parser.parse_args()

    flite = ctypes.CDLL("libflite.so.1")
    voice_lib = ctypes.CDLL("libflite_cmu_us_kal16.so.1")
    flite.flite_init.argtypes = []
    flite.flite_init.restype = ctypes.c_int
    flite.flite_init()
    register = voice_lib.register_cmu_us_kal16
    register.argtypes = [ctypes.c_char_p]
    register.restype = ctypes.c_void_p
    voice = register(None)
    if not voice:
        raise RuntimeError("The offline Flite voice could not start.")
    synthesize = flite.flite_text_to_speech
    synthesize.argtypes = [ctypes.c_char_p, ctypes.c_void_p, ctypes.c_char_p]
    synthesize.restype = ctypes.c_float
    synthesize(args.text.encode("utf-8"), voice, str(args.output).encode())
    with wave.open(str(args.output), "rb") as audio:
        if not audio.getnframes():
            raise RuntimeError("No audio was produced.")
        print(f"{audio.getnframes() / audio.getframerate():.2f} seconds of audio")


if __name__ == "__main__":
    main()
