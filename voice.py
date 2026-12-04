import io
import wave
from functools import lru_cache
from pathlib import Path
from threading import Lock

import numpy as np
from moonshine_voice import ModelArch, Transcriber

from render_voice import render_wav

MODELS = Path("data/.state/consumer-call-training/moonshine").resolve()
_stt_lock = Lock()


@lru_cache(maxsize=1)
def listener():
    path = MODELS / "stt/download.moonshine.ai/model/tiny-en/quantized/tiny-en"
    return Transcriber(model_path=path, model_arch=ModelArch.TINY)


@lru_cache(maxsize=24)
def speak(line: str) -> bytes:
    return render_wav(line)


def read_speech(data: bytes) -> tuple[list[float], int]:
    try:
        with wave.open(io.BytesIO(data), "rb") as wav:
            rate, frames = wav.getframerate(), wav.getnframes()
            if wav.getnchannels() != 1 or wav.getsampwidth() != 2 or not (8000 <= rate <= 48000):
                raise ValueError("The audio format is not supported.")
            if not (0 < frames <= rate * 20):
                raise ValueError("Speak for up to 20 seconds at a time.")
            payload = wav.readframes(frames)
    except (wave.Error, EOFError) as error:
        raise ValueError("Could not read the recorded audio.") from error
    if len(payload) != frames * 2:
        raise ValueError("The recorded audio is incomplete.")
    samples = np.frombuffer(payload, dtype="<i2").astype(np.float32) / 32768
    if np.max(np.abs(samples)) < 0.008:
        return [], rate
    return samples.tolist(), rate


def listen(data: bytes) -> str:
    samples, rate = read_speech(data)
    if not samples:
        return ""
    with _stt_lock:
        transcript = listener().transcribe_without_streaming(samples, rate)
    return " ".join(line.text.strip() for line in transcript.lines if line.text.strip())
