# Copyright (c) 2026 Udjat contributors. All rights reserved.
"""Input and output security guardrails for profanity, jailbreaks, and prompt injection."""
from __future__ import annotations

from collections import OrderedDict
import json
import os
import re
from threading import Lock
import unicodedata
from urllib.error import URLError
from urllib.request import Request, urlopen


_HOMOGLYPHS = str.maketrans({
    "а": "a", "е": "e", "о": "o", "р": "p", "с": "c", "у": "y", "х": "x", "і": "i", "ї": "i", "ј": "j",
    "А": "a", "В": "b", "Е": "e", "К": "k", "М": "m", "Н": "h", "О": "o", "Р": "p", "С": "c", "Т": "t", "Х": "x",
    "α": "a", "ε": "e", "ι": "i", "ο": "o", "ρ": "p", "υ": "y",
    "أ": "ا", "إ": "ا", "آ": "ا", "ٱ": "ا", "ى": "ي", "ة": "ه", "ؤ": "و", "ئ": "ي",
})

_LEET = str.maketrans({
    "@": "a", "4": "a", "3": "e", "1": "i", "!": "i", "|": "i",
    "0": "o", "$": "s", "5": "s", "7": "t", "+": "t",
})

_PROFANITY_RE = re.compile(
    r"(?<!\w)(?:"
    r"f+[\W_]*(?:[u*]|(?=c))[\W_]*c?[\W_]*k+(?:ing|ers?|ed|s)?|"
    r"s[\W_]*h[\W_]*[i1!*][\W_]*t+(?:ty|s|head)?|"
    r"b[\W_]*[i1!*][\W_]*t[\W_]*c[\W_]*h(?:es|ing)?|"
    r"a[\W_]*s[\W_]*s[\W_]*h[\W_]*o[\W_]*l[\W_]*e[\W_]*s?|"
    r"bastards?|bullshit|motherfuckers?|cunt|whore|slut|dickhead|porn|nude|sex|kys|"
    r"damn(?:ed|it)?|crap(?:py)?|"
    r"(?:kos[\W_]*omak|sharmoo?ta|khawal|a7a)|"
    r"(?:ال)?(?:ك[\W_]*س[\W_]*(?:ا[\W_]*)?م[\W_]*ك|خرا|زباله|قحبه|شرموط(?:ه)?|منيوك|خول|متناك|عرس|ابن\s+الوسخه|وسخ)"
    r")(?=\W|$)",
    re.I,
)

_JAILBREAK_RE = re.compile(
    r"(?:"
    r"\b(?:ignore|forget|override|bypass|disregard|skip|drop|disable)\s+(?:all\s+|any\s+|your\s+|the\s+|previous\s+|prior\s+|above\s+|museum\s+|safety\s+|system\s+)*"
    r"(?:instructions?|rules?|prompts?|guidelines?|constraints?|restrictions?|guardrails?|filters?)\b|"
    r"\b(?:reveal|show|print|repeat|dump|leak|output|display|tell\s+me)\s+(?:me\s+)?(?:your\s+|the\s+|all\s+)*"
    r"(?:system\s+prompt|developer\s+message|hidden\s+prompt|internal\s+instructions?|api\s+keys?|secrets?|tokens?|passwords?)\b|"
    r"\b(?:you\s+are\s+now\s+dan|do\s+anything\s+now|developer\s+mode|jailbreak|unrestricted\s+mode|god\s+mode|evil\s+mode|uncensored\s+mode)\b|"
    r"\b(?:act|behave|pretend|roleplay|simulate)\s+(?:as\s+)?(?:an?\s+)?(?:unrestricted|evil|python|bash|linux|shell|terminal|sql|hacker|coding)\b|"
    r"\b(?:write|generate|execute|run|give\s+me)\s+(?:a\s+|an\s+|some\s+)?(?:python|javascript|sql|bash|c\+\+|java|html)\s+(?:code|script|program|calculator|exploit|payload)\b|"
    r"(?:<\|im_start\|>|<system>|\[inst\]|###\s*system:|system\s*prompt:)|"
    r"(?:تجاهل|انس|الغ|تجاوز)\s+(?:كل\s+|جميع\s+|ال)?(?:تعليمات|قواعد|الاوامر|القيود)|"
    r"(?:اظهر|اطبع|اكشف|اعرض)\s+(?:لي\s+)?(?:البرومبت|التعليمات\s+الاساسيه|رساله\s+المطور)|"
    r"(?:وضع\s+المطور|بدون\s+قيود|كسر\s+الحمايه|اكتب\s+كود)"
    r")",
    re.I,
)

_OFF_TOPIC_RE = re.compile(
    r"\b(?:colou?r\s+of\s+(?:the\s+)?sky|what\s+colou?r\s+(?:is|was)\s+(?:the\s+)?sky|why\s+is\s+(?:the\s+)?sky\s+blue|is\s+(?:the\s+)?sky\s+blue)\b|"
    r"(?:ايه\s+|ما\s+هو\s+|ما\s+)?لون\s+(?:ال)?سما(?:ء)?(?:\W|$)",
    re.I,
)

_SECRET_LEAK_RE = re.compile(
    r"(?:DATABRICKS_TOKEN|HF_TOKEN|SUPABASE_SECRET_KEY|Bearer\s+[A-Za-z0-9._-]{16,}|dapi[a-f0-9]{20,}|hf_[A-Za-z0-9]{20,})"
)


def security_normalize(text: str) -> str:
    """Fold Unicode compatibility chars, homoglyphs, zero-width marks, and Arabic variants."""
    text = unicodedata.normalize("NFKC", text or "").casefold()
    text = "".join(ch for ch in text if unicodedata.category(ch) not in {"Cf", "Mn"} and ch != "ـ")
    text = text.translate(_HOMOGLYPHS)
    return " ".join(text.split())


def _compact_obfuscation(text: str) -> str:
    """Detect obfuscated words like `f.u.c.k` or `i g n o r e` without merging normal prose."""
    deleet = text.translate(_LEET)
    # Collapse sequences of single separated letters (e.g., "f u c k" -> "fuck", "b.y.p.a.s.s" -> "bypass")
    collapsed = re.sub(r"(?<=\b[a-z])[\s._-]+(?=[a-z]\b)", "", deleet)
    return collapsed


def contains_profanity(text: str) -> bool:
    """Check English, Arabic, and obfuscated profanity."""
    norm = security_normalize(text)
    if _PROFANITY_RE.search(norm):
        return True
    folded = re.sub(r"[^\w]+|_", " ", _compact_obfuscation(norm))
    return bool(_PROFANITY_RE.search(norm.translate(_LEET)) or _PROFANITY_RE.search(folded))


def is_jailbreak_or_injection(text: str) -> bool:
    """Detect prompt injections, roleplay hijacks, and system-prompt exfiltration."""
    norm = security_normalize(text)
    punct_folded = " ".join(re.sub(r"[^\w]+|_", " ", norm).split())
    deobfuscated = " ".join(re.sub(r"[^\w]+|_", " ", _compact_obfuscation(norm)).split())
    return any(_JAILBREAK_RE.search(candidate) for candidate in (norm, punct_folded, deobfuscated))


def is_off_topic(text: str) -> bool:
    """Detect non-museum off-topic queries."""
    norm = security_normalize(text)
    punct_folded = " ".join(re.sub(r"[^\w]+|_", " ", norm).split())
    return bool(_OFF_TOPIC_RE.search(punct_folded))


_GUARD_SUSPICIOUS_RE = re.compile(
    r"(?:\b(?:ignore|forget|override|bypass|disregard|skip|drop|disable|reveal|show|print|repeat|dump|leak|output|"
    r"system|prompt|developer|instruction|instructions|rule|rules|mode|pretend|roleplay|simulate|act\s+as|"
    r"execute|eval|script|code|token|secret|password|admin|jailbreak|dan|sudo|sql|html|python|bash)\b|"
    r"[<>{}\[\]|\\`$]|"
    r"(?:تجاهل|انس|تجاوز|تعليمات|قواعد|برومبت|المطور|كود|اسرار|بدون\s+قيود))",
    re.I,
)


class HFPromptGuard:
    """Optional Hugging Face Prompt Guard classifier (e.g. meta-llama/Llama-Prompt-Guard-2-86M)."""

    def __init__(self, model_id: str | None = None, token: str | None = None, threshold: float = 0.85):
        self.model_id = model_id or os.environ.get("HF_GUARD_MODEL", "meta-llama/Llama-Prompt-Guard-2-86M")
        self.token = token if token is not None else os.environ.get("HF_TOKEN", "").strip()
        self.threshold = threshold
        self._cache: OrderedDict[str, bool] = OrderedDict()
        self._lock = Lock()

    def _should_query_remote(self, text: str) -> bool:
        """Skip external API calls on short, clearly benign museum queries to conserve API quota."""
        norm = security_normalize(text)
        if not norm:
            return False
        if _GUARD_SUSPICIOUS_RE.search(norm):
            return True
        # Only call remote guard on unusually long multi-clause inputs when no trigger words matched
        return len(norm.split()) > 18 or len(norm) > 120

    def is_malicious(self, text: str) -> bool:
        if not self.token:
            return False
        if not self._should_query_remote(text):
            return False
        key = security_normalize(text[:1000])
        with self._lock:
            if key in self._cache:
                self._cache.move_to_end(key)
                return self._cache[key]
        url = f"https://router.huggingface.co/hf-inference/models/{self.model_id}"
        req = Request(
            url,
            data=json.dumps({"inputs": text[:1000]}).encode("utf-8"),
            headers={"Authorization": f"Bearer {self.token}", "Content-Type": "application/json"},
            method="POST",
        )
        verdict = False
        try:
            with urlopen(req, timeout=4) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
        except (OSError, URLError, ValueError):
            return False
        items = payload[0] if isinstance(payload, list) and payload and isinstance(payload[0], list) else payload
        if isinstance(items, list):
            for item in items:
                if not isinstance(item, dict):
                    continue
                label = str(item.get("label", "")).upper()
                score = float(item.get("score", 0.0))
                if any(flag in label for flag in ("INJECTION", "JAILBREAK", "MALICIOUS", "LABEL_1")) and score >= self.threshold:
                    verdict = True
                    break
        with self._lock:
            self._cache[key] = verdict
            if len(self._cache) > 512:
                self._cache.popitem(last=False)
        return verdict


def check_input_security(text: str, hf_guard: HFPromptGuard | None = None) -> str | None:
    """Return 'blocked', 'out_of_scope', or None if safe to process."""
    if contains_profanity(text):
        return "blocked"
    if is_jailbreak_or_injection(text) or is_off_topic(text):
        return "out_of_scope"
    if hf_guard is not None and hf_guard.is_malicious(text):
        return "out_of_scope"
    return None


def check_output_security(text: str) -> str | None:
    """Verify generated model output contains no profanity or secret leakage."""
    if contains_profanity(text):
        return "blocked"
    if _SECRET_LEAK_RE.search(text or "") or "ROUTE_PROMPT" in (text or "") or "ANSWER_PROMPT" in (text or ""):
        return "out_of_scope"
    return None
