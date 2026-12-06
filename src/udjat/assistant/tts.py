"""Neural multi-voice TTS service (Microsoft Azure/Edge Neural Voices + optional Hugging Face TTS)."""
from __future__ import annotations

from collections import OrderedDict
import json
import os
import re
from threading import Lock
from urllib.error import URLError
from urllib.request import Request, urlopen

from .museum_chat import language_of, prepare_speech_text  # noqa: F401  (language_of kept for older imports)
from .security import check_output_security, contains_profanity


EDGE_VOICES = {
    ("en", "female", "person"): "en-GB-SoniaNeural",
    ("en", "male", "person"): "en-GB-RyanNeural",
    ("en", "neutral", "person"): "en-GB-RyanNeural",
    ("en", "female", "guide"): "en-GB-LibbyNeural",
    ("en", "male", "guide"): "en-GB-ThomasNeural",
    ("en", "neutral", "guide"): "en-GB-ThomasNeural",
    ("ar", "female", "person"): "ar-EG-SalmaNeural",
    ("ar", "male", "person"): "ar-EG-ShakirNeural",
    ("ar", "neutral", "person"): "ar-EG-ShakirNeural",
    ("ar", "female", "guide"): "ar-EG-SalmaNeural",
    ("ar", "male", "guide"): "ar-EG-ShakirNeural",
    ("ar", "neutral", "guide"): "ar-EG-ShakirNeural",
}

# Backup voices, tried in order when the matched voice returns no audio.
FALLBACK_VOICES = {
    "ar": ("ar-EG-ShakirNeural", "ar-EG-SalmaNeural", "ar-SA-HamedNeural", "ar-SA-ZariyahNeural"),
    "en": ("en-GB-RyanNeural", "en-GB-SoniaNeural", "en-US-GuyNeural", "en-US-JennyNeural"),
}
_ARABIC = re.compile(r"[\u0600-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufeff]")
_LATIN = re.compile(r"[A-Za-z]")


def speech_language(text: str, requested: str = "auto") -> str:
    """Pick the voice language from the text itself.

    Arabic script always gets an Arabic voice: an English voice returns no audio for Arabic text, and an
    Arabic voice still reads the occasional English name in an Arabic answer correctly.
    """
    arabic = len(_ARABIC.findall(text or ""))
    latin = len(_LATIN.findall(text or ""))
    if arabic and arabic >= latin * 0.25:
        return "ar"
    if requested == "ar" and arabic:
        return "ar"
    return "en"


_AUDIO_CACHE: OrderedDict[tuple[str, str, str, str], tuple[bytes, str, str]] = OrderedDict()
_CACHE_LOCK = Lock()


def select_voice_id(language: str, gender: str = "neutral", persona: str = "guide") -> str:
    """Return the matched neural voice ID for language, gender, and persona."""
    lang = "ar" if language == "ar" else "en"
    g = gender if gender in {"female", "male", "neutral"} else "neutral"
    p = "person" if persona == "person" else "guide"
    return EDGE_VOICES.get((lang, g, p), "en-GB-ThomasNeural" if lang == "en" else "ar-EG-ShakirNeural")


async def _edge_synthesize(text: str, voice: str) -> bytes:
    import edge_tts

    rate = "-8%" if voice.startswith("ar-") else "-4%"   # Arabic sounds clearer a little slower
    comm = edge_tts.Communicate(text, voice, rate=rate)
    chunks = []
    async for msg in comm.stream():
        if msg.get("type") == "audio":
            chunks.append(msg["data"])
    audio = b"".join(chunks)
    if not audio:
        raise RuntimeError("Neural TTS returned empty audio")
    return audio


def _hf_tts_synthesize(text: str, language: str, token: str) -> tuple[bytes, str]:
    model_id = (
        os.environ.get("HF_TTS_AR_MODEL", "facebook/mms-tts-ara")
        if language == "ar"
        else os.environ.get("HF_TTS_EN_MODEL", "hexgrad/Kokoro-82M")
    )
    req = Request(
        f"https://router.huggingface.co/hf-inference/models/{model_id}",
        data=json.dumps({"inputs": text[:1200]}).encode("utf-8"),
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
        method="POST",
    )
    with urlopen(req, timeout=20) as resp:
        audio = resp.read()
        mime = resp.headers.get_content_type() or "audio/wav"
    if len(audio) < 64:
        raise RuntimeError("Hugging Face TTS returned invalid audio")
    return audio, mime


async def synthesize_speech(
    text: str,
    language: str = "auto",
    gender: str = "neutral",
    persona: str = "guide",
) -> tuple[bytes, str, str]:
    """Synthesize safe, pronunciation-normalized neural speech.

    Returns (audio_bytes, media_type, voice_id).
    """
    raw = (text or "").strip()
    if not raw or len(raw) > 2500:
        raise ValueError("Speech text must contain 1 to 2,500 characters")
    if contains_profanity(raw) or check_output_security(raw):
        raise ValueError("Speech blocked by safety filter")

    lang = speech_language(raw, language if language in {"auto", "en", "ar"} else "auto")
    clean = prepare_speech_text(raw, lang) or raw
    voice = select_voice_id(lang, gender, persona)
    cache_key = (clean, lang, gender, persona)

    with _CACHE_LOCK:
        cached = _AUDIO_CACHE.get(cache_key)
        if cached is not None:
            _AUDIO_CACHE.move_to_end(cache_key)
            return cached

    hf_token = os.environ.get("HF_TOKEN", "").strip()
    if hf_token and os.environ.get("MUSEUM_TTS_PROVIDER", "").lower() == "hf":
        try:
            audio, mime = _hf_tts_synthesize(clean, lang, hf_token)
            result = (audio, mime, f"hf:{lang}")
            with _CACHE_LOCK:
                _AUDIO_CACHE[cache_key] = result
                if len(_AUDIO_CACHE) > 256:
                    _AUDIO_CACHE.popitem(last=False)
            return result
        except (OSError, URLError, RuntimeError, ValueError):
            pass

    audio, last_error = b"", None
    for candidate in dict.fromkeys((voice, *FALLBACK_VOICES[lang])):
        try:
            audio = await _edge_synthesize(clean, candidate)
            voice = candidate
            break
        except Exception as exc:  # network hiccup or a voice that returned nothing: try the next voice
            last_error = exc
    if not audio:
        raise RuntimeError(f"Neural TTS unavailable: {last_error}")
    result = (audio, "audio/mpeg", voice)
    with _CACHE_LOCK:
        _AUDIO_CACHE[cache_key] = result
        if len(_AUDIO_CACHE) > 64:
            _AUDIO_CACHE.popitem(last=False)
    return result
