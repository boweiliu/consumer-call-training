import io
import wave
from functools import lru_cache
from pathlib import Path
from threading import Lock

import numpy as np
from moonshine_voice import ModelArch, TextToSpeech, Transcriber

MODELS = Path("data/.state/consumer-call-training/moonshine").resolve()
TTS_VOICE = "kokoro_af_heart"
_tts_lock = Lock()
_stt_lock = Lock()


@lru_cache(maxsize=1)
def speaker():
    return TextToSpeech().language("en_us").voice(TTS_VOICE).models_from(MODELS / "tts").load()


@lru_cache(maxsize=1)
def listener():
    path = MODELS / "stt/download.moonshine.ai/model/tiny-en/quantized/tiny-en"
    return Transcriber(model_path=path, model_arch=ModelArch.TINY)


@lru_cache(maxsize=24)
def speak(line: str) -> bytes:
    with _tts_lock:
        audio, rate = speaker().synthesize(line)
    if not len(audio):
        raise RuntimeError("The voice did not synthesize audio.")
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as wav:
        wav.setparams((1, 2, rate, 0, "NONE", "not compressed"))
        wav.writeframes((np.clip(audio, -1.0, 1.0) * 32767).astype("<i2").tobytes())
    return buffer.getvalue()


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
