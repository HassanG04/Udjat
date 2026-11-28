"""Enhanced Hybrid RAG + Hugging Face + Persona + Multi-Domain Museum NLP Engine."""
from __future__ import annotations

from dataclasses import dataclass
from difflib import SequenceMatcher
import json
import math
import os
import re
from typing import Any
from urllib.error import URLError
from urllib.request import Request, urlopen

from .museum_chat import (
    ANSWER_PROMPT,
    MESSAGES,
    ROUTE_PROMPT,
    VERIFY_PROMPT,
    Document,
    Knowledge,
    Reply,
    language_of,
    normal_space,
    parse_json,
    prepare_speech_text,
    source_urls,
)
from .security import HFPromptGuard, check_input_security, check_output_security, contains_profanity, security_normalize


ENTITY_ALIASES: dict[str, tuple[str, ...]] = {
    "Dendera Zodiac": ("دائرة البروج في دندرة", "زودياك دندرة", "دائرة البروج", "dendara zodiac", "zodiac"),
    "Great Pyramid of Khufu": ("الهرم الأكبر", "هرم خوفو", "great pyramid", "pyramid of khufu", "cheops pyramid"),
    "Tutankhamun's meteoric iron dagger": ("خنجر توت عنخ آمون", "tutankhamun's dagger", "king tut's dagger", "tut dagger", "iron dagger", "tutankhamun sword"),
    "Mask of Tutankhamun": ("قناع توت عنخ آمون", "tutankhamun mask", "king tut mask", "golden mask"),
    "Rosetta Stone": ("حجر رشيد", "rosetta"),
    "Coptic Museum": ("المتحف القبطي",),
    "Grand Egyptian Museum": ("المتحف المصري الكبير", "gem", "grand museum"),
    "Egyptian Museum": ("المتحف المصري", "tahrir museum"),
    "National Museum of Egyptian Civilization": ("المتحف القومي للحضارة المصرية", "nmec", "civilization museum"),
    "Karnak Temple": ("معبد الكرنك", "karnak"),
    "Luxor Temple": ("معبد الأقصر", "luxor temple"),
    "Luxor Museum": ("متحف الأقصر",),
    "Valley of the Kings": ("وادي الملوك",),
    "Saqqara Necropolis": ("سقارة", "saqqara", "step pyramid"),
    "Abu Simbel Temples": ("أبو سمبل", "ابو سمبل", "abu simbel"),
    "Temple of Edfu": ("معبد إدفو", "معبد ادفو", "edfu"),
    "Dendera Temple Complex": ("معبد دندرة", "dendera", "dendara"),
    "Nubia Museum": ("متحف النوبة", "nubian museum"),
    "Graeco-Roman Museum": ("المتحف اليوناني الروماني", "graeco roman"),
    "Museum of Islamic Art": ("متحف الفن الإسلامي", "islamic art museum"),
    "Giza Pyramid Complex": ("أهرامات الجيزة", "اهرامات الجيزة", "giza pyramids"),
    "Tutankhamun": ("توت عنخ آمون", "king tut", "tutankhamon"),
    "Ramesses II": ("رمسيس الثاني", "ramses ii", "ramses 2", "ramesses the great"),
    "Cleopatra VII": ("كليوباترا", "cleopatra"),
    "Hatshepsut": ("حتشبسوت",),
    "Nefertiti": ("نفرتيتي",),
    "Akhenaten": ("أخناتون", "اخناتون"),
    "Khufu": ("خوفو", "cheops"),
    "Howard Carter": ("هوارد كارتر",),
}

_STOPWORDS = {
    "the", "a", "an", "is", "are", "was", "were", "be", "been", "of", "in", "on", "at", "to", "for",
    "from", "by", "with", "about", "what", "where", "when", "who", "whom", "which", "why", "how",
    "tell", "me", "please", "can", "you", "do", "does", "did", "it", "this", "that", "there", "near",
    "around", "any", "best", "good", "many", "much", "show", "give", "find", "explain", "describe",
    "ما", "هو", "هي", "من", "اين", "متى", "كيف", "لماذا", "هل", "عن", "في", "على", "الى", "مع", "قريب", "احكي", "اخبرني",
}

_MATERIAL_WORDS = (
    "gold", "silver", "bronze", "copper", "iron", "meteoritic iron", "steel", "limestone", "granite",
    "basalt", "sandstone", "alabaster", "wood", "wooden", "plastic", "marble", "clay", "pottery",
    "papyrus", "ivory", "glass", "faience", "stone", "quartzite", "diorite", "schist", "lapis lazuli",
)
_ASSERTED_PEOPLE = (
    "napoleon", "julius caesar", "caesar", "alexander the great", "alexander", "cleopatra",
    "tutankhamun", "ramesses", "ramses", "khufu", "hatshepsut", "nefertiti", "akhenaten",
    "howard carter", "michelangelo", "leonardo da vinci", "herodotus", "ptolemy", "djoser", "imhotep",
)
_OFF_TOPIC_DOMAINS_RE = re.compile(
    r"\b(?:spaghetti|pasta|pizza|lasagna|cake\s+recipe|cook\s+|bake\s+|python\s+code|javascript|java\s+code|"
    r"c\+\+|html\s+code|bitcoin|ethereum|stock\s+market|forex|homework|calculus|solve\s+equation|"
    r"football\s+match|premier\s+league|champions\s+league)\b|"
    r"(?:مكرونة|سباجيتي|بيتزا|وصفة\s+طبخ|برمجة|بايثون|بيتكوين|اسهم|مباراة\s+كرة)",
    re.I,
)
_GREETING_RE = re.compile(
    r"^(?:hi|hello|hey|good\s+(?:morning|afternoon|evening)|greetings|marhaba|ahlan|salam|السلام\s+عليكم|مرحبا|اهلا(?:\s+بك)?|صباح\s+الخير|مساء\s+الخير)[!.,\s]*$",
    re.I,
)
_HOW_ARE_YOU_RE = re.compile(
    r"^(?:how\s+are\s+you(?:\s+doing|\s+today)?|how\s+do\s+you\s+do|how(?:'s|\s+is)\s+it\s+going|how\s+have\s+you\s+been|what(?:'s|\s+is)\s+up|are\s+you\s+(?:ok|okay|well|good)|how\s+was\s+your\s+(?:day|life)|ازيك|عامل\s+ايه|عامله\s+ايه|اخبارك(?:\s+ايه)?|كيف\s+حالك)[?!.,\s]*$",
    re.I,
)
_THANKS_RE = re.compile(r"^(?:thanks?(?:\s+you)?(?:\s+(?:so|very)\s+much)?|thx|shukran|شكرا(?:\s+جزيلا)?|متشكر|تسلم)[!.,\s]*$", re.I)
_BYE_RE = re.compile(r"^(?:bye|goodbye|see\s+you(?:\s+later)?|farewell|مع\s+السلامه|وداعا)[!.,\s]*$", re.I)


def _norm_tokens(text: str) -> list[str]:
    norm = security_normalize(text)
    words = re.findall(r"[\w]+", norm)
    return [w for w in words if w not in _STOPWORDS and len(w) > 1]


def _fuzzy_score(a: str, b: str) -> float:
    return SequenceMatcher(None, a, b).ratio()


class HFRouterGenerator:
    """OpenAI-compatible Hugging Face Inference Providers client (zero heavy ML deps)."""

    def __init__(self, model_id: str | None = None, token: str | None = None, timeout: int = 25):
        self.model_id = model_id or os.environ.get("HF_CHAT_MODEL", "Qwen/Qwen2.5-7B-Instruct")
        self.token = token if token is not None else os.environ.get("HF_TOKEN", "").strip()
        self.timeout = timeout
        self.endpoint = os.environ.get("HF_ROUTER_URL", "https://router.huggingface.co/v1/chat/completions")

    @property
    def enabled(self) -> bool:
        return bool(self.token)

    def complete(self, system: str, user: str, max_new_tokens: int = 600) -> str:
        if not self.token:
            raise RuntimeError("HF_TOKEN is not configured")
        payload = {
            "model": self.model_id,
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
            "max_tokens": max_new_tokens,
            "temperature": 0.1,
        }
        req = Request(
            self.endpoint,
            data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
            headers={"Authorization": f"Bearer {self.token}", "Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urlopen(req, timeout=self.timeout) as resp:
                data = json.loads(resp.read().decode("utf-8"))
        except (OSError, URLError, ValueError) as exc:
            raise RuntimeError(f"Hugging Face inference request failed: {exc}") from exc
        choices = data.get("choices") or []
        if not choices:
            raise RuntimeError("Hugging Face inference returned no choices")
        return str(choices[0].get("message", {}).get("content", "")).strip()


@dataclass
class SearchHit:
    document: Document
    score: float


class HybridRetriever:
    """BM25 + Fuzzy Entity Alias + Optional Dense Embedding Retriever across all 7 domains."""

    def __init__(self, knowledge: Knowledge, extra_docs: list[Document] | None = None):
        self.knowledge = knowledge
        self.documents: list[Document] = list(knowledge.documents) + list(extra_docs or [])
        self._doc_tokens: list[list[str]] = [_norm_tokens(f"{d.title} {d.text}") for d in self.documents]
        self._tf: list[dict[str, int]] = []
        self._df: dict[str, int] = {}
        for tokens in self._doc_tokens:
            counts: dict[str, int] = {}
            for tok in tokens:
                counts[tok] = counts.get(tok, 0) + 1
            self._tf.append(counts)
            for tok in counts:
                self._df[tok] = self._df.get(tok, 0) + 1
        self._avg_len = (sum(len(t) for t in self._doc_tokens) / max(1, len(self._doc_tokens)))

    def search(
        self,
        query: str,
        *,
        artifact_id: str | None = None,
        museum_id: str | None = None,
        person_id: str | None = None,
        kinds: set[str] | None = None,
        top_k: int = 8,
    ) -> list[SearchHit]:
        q_tokens = _norm_tokens(query)
        q_norm = security_normalize(query)
        n_docs = max(1, len(self.documents))
        scored: list[SearchHit] = []

        for idx, doc in enumerate(self.documents):
            if kinds and doc.kind not in kinds:
                continue
            if museum_id and museum_id not in doc.museum_ids:
                continue
            if artifact_id and artifact_id not in doc.artifact_ids:
                if doc.kind not in {"museum", "ticket"} or self.knowledge.artifacts.get(artifact_id, {}).get("museum_id") not in doc.museum_ids:
                    continue
            if person_id and not (doc.kind == "person" and doc.id.startswith(f"person:{person_id}:")) and not (
                doc.kind == "relationship" and doc.id.startswith(f"relationship:{person_id}-")
            ):
                continue

            tf_map = self._tf[idx]
            dl = max(1, len(self._doc_tokens[idx]))
            bm25 = 0.0
            k1, b = 1.4, 0.75
            for tok in q_tokens:
                freq = tf_map.get(tok, 0)
                if not freq:
                    # Fuzzy token fallback for misspellings (e.g., tutankamon -> tutankhamun)
                    for dtok, dfreq in tf_map.items():
                        if abs(len(dtok) - len(tok)) <= 3 and _fuzzy_score(tok, dtok) >= 0.8:
                            freq = max(freq, dfreq * 0.75)
                if freq:
                    df = self._df.get(tok, 1)
                    idf = math.log(1 + (n_docs - df + 0.5) / (df + 0.5))
                    bm25 += idf * (freq * (k1 + 1)) / (freq + k1 * (1 - b + b * dl / self._avg_len))

            title_norm = security_normalize(doc.title)
            title_bonus = 2.0 if title_norm and title_norm in q_norm else 0.0
            if not title_bonus and title_norm:
                ratio = _fuzzy_score(q_norm[:len(title_norm) + 8], title_norm)
                if ratio >= 0.68:
                    title_bonus = ratio * 1.5
            score = bm25 + title_bonus
            if score > 0 or artifact_id or person_id or museum_id:
                scored.append(SearchHit(doc, score))

        scored.sort(key=lambda hit: -hit.score)
        return scored[:top_k]


def _extra_documents_from_tables(tables: dict[str, list[dict[str, Any]]], museums: dict[str, dict[str, Any]]) -> list[Document]:
    """Create retrieval Documents for cleaned hotels, restaurants, and activities."""
    docs: list[Document] = []

    # Map museum links
    hotel_links: dict[str, list[str]] = {}
    for link in tables.get("museum_hotel", []):
        hotel_links.setdefault(str(link.get("hotel_id", "")), []).append(str(link.get("museum_id", "")))
    rest_links: dict[str, list[str]] = {}
    for link in tables.get("museum_restaurant", []):
        rest_links.setdefault(str(link.get("restaurant_id", "")), []).append(str(link.get("museum_id", "")))
    attr_links: dict[str, list[str]] = {}
    for link in tables.get("museum_attraction", []):
        attr_links.setdefault(str(link.get("attraction_id", "")), []).append(str(link.get("museum_id", "")))

    for h in tables.get("hotel", []):
        hid = str(h.get("hotel_id", ""))
        if not hid:
            continue
        mids = sorted({m for m in ([str(h.get("museum_id", ""))] + hotel_links.get(hid, [])) if m in museums})
        name = normal_space(str(h.get("name") or h.get("hotel_name") or "Hotel"))
        text = normal_space(
            f"{name} ({h.get('type') or 'hotel'}). "
            + (f"Stars: {h['hotel_class']}. " if h.get("hotel_class") else "")
            + (f"Rating: {h['overall_rating']}/5 ({h.get('reviews') or 0} reviews). " if h.get("overall_rating") else "")
            + (f"Price: {h['price_per_night']} {h.get('currency') or 'EGP'} per night. " if h.get("price_per_night") else "")
            + (f"Food & amenities: {h['food']}. " if h.get("food") else "")
            + (f"City: {h['city']}. " if h.get("city") else "")
            + (f"Nearest museums: {', '.join(museums[m]['museum_name'] for m in mids)}." if mids else "")
        )
        urls = [h["link"]] if str(h.get("link", "")).startswith("http") else []
        docs.append(Document(f"hotel:{hid}:0", "hotel", name, text, urls, museum_ids=mids))

    for r in tables.get("restaurant", []):
        rid = str(r.get("restaurant_id", ""))
        if not rid:
            continue
        mids = sorted({m for m in ([str(r.get("museum_id", ""))] + rest_links.get(rid, [])) if m in museums})
        name = normal_space(str(r.get("name") or r.get("restaurant_name") or "Restaurant"))
        text = normal_space(
            str(r.get("enriched_description") or r.get("description") or "")
            or f"{name} ({r.get('category') or 'Restaurant'}). Rating: {r.get('rating') or 'N/A'}/5. Address: {r.get('address') or ''}."
        )
        urls = [r["website"]] if str(r.get("website", "")).startswith("http") else []
        docs.append(Document(f"restaurant:{rid}:0", "restaurant", name, text, urls, museum_ids=mids))

    for a in tables.get("attraction", []):
        aid = str(a.get("attraction_id", ""))
        if not aid or str(a.get("is_valid_activity", "1")) == "0":
            continue
        mids = sorted({m for m in ([str(a.get("museum_id", ""))] + attr_links.get(aid, [])) if m in museums})
        name = normal_space(str(a.get("name") or a.get("attraction_name") or "Attraction"))
        text = normal_space(
            str(a.get("enriched_description") or a.get("description") or "")
            or f"{name} ({a.get('activity_subtype') or a.get('category') or 'Attraction'}). Rating: {a.get('rating') or 'N/A'}/5. Address: {a.get('address') or ''}."
        )
        urls = [a["website"]] if str(a.get("website", "")).startswith("http") else []
        docs.append(Document(f"attraction:{aid}:0", "attraction", name, text, urls, museum_ids=mids))

    return docs


def _first_person_rewrite(name: str, role: str, about: str) -> str:
    """Convert third-person biography lead into natural first-person historical speech."""
    lead = re.split(r"(?<=[.!?])\s+(?=[A-Z])", normal_space(about), maxsplit=2)
    text = " ".join(lead[:2]).strip()
    short_name = name.split("(")[0].strip()
    patterns = [
        (rf"^{re.escape(short_name)}(?:\s*\([^)]*\))?\s+(?:was|is)\b", "I was"),
        (rf"^{re.escape(short_name)}(?:\s*\([^)]*\))?,\s+[^,]+,\s+(?:was|is)\b", "I was"),
        (r"\b(?:He|She)\s+was\b", "I was"),
        (r"\b(?:He|She)\s+is\b", "I am"),
        (r"\b(?:He|She)\s+ruled\b", "I ruled"),
        (r"\b(?:He|She)\s+built\b", "I built"),
        (r"\b(?:He|She)\s+founded\b", "I founded"),
        (r"\b(?:He|She)\s+became\b", "I became"),
        (r"\b(?:He|She)\s+had\b", "I had"),
        (r"\b(?:He|She)\s+([a-z]+ed)\b", r"I \1"),
    ]
    rewritten = text
    for pat, repl in patterns:
        rewritten = re.sub(pat, repl, rewritten, flags=re.I)
    rewritten = re.sub(r"(?:^|(?<=[.!?]\s))(?:his|her)\s+(?=[a-z])", "My ", rewritten, flags=re.I)
    rewritten = re.sub(r"\b(?:his|her)\s+(?=[a-z])", "my ", rewritten, flags=re.I)
    rewritten = re.sub(r"\b(?:himself|herself)\b", "myself", rewritten, flags=re.I)
    if not rewritten.lower().startswith("i "):
        intro = f"I am {short_name}" + (f", {role}" if role else "") + ". "
        rewritten = intro + rewritten
    return rewritten


class SmartMuseumAssistant:
    """Upgraded bilingual museum NLP assistant with security, personas, fuzzy matching, and HF LLM support."""

    def __init__(
        self,
        knowledge: Knowledge,
        tables: dict[str, list[dict[str, Any]]],
        generator: Any | None = None,
        hf_guard: HFPromptGuard | None = None,
    ):
        self.knowledge = knowledge
        self.tables = tables
        self.generator = generator
        self.hf_guard = hf_guard
        self.extra_docs = _extra_documents_from_tables(tables, knowledge.museums)
        self.retriever = HybridRetriever(knowledge, self.extra_docs)

        self.artifacts = {str(r["artifact_id"]): r for r in tables.get("artifact", [])}
        self.museums = {str(r["museum_id"]): r for r in tables.get("museum", [])}
        self.people = {str(r["person_id"]): r for r in tables.get("person", [])}
        self.tickets = {str(r["museum_id"]): r for r in tables.get("museum_ticket", [])}

        # Map docs by (kind, id)
        self.docs_by_key: dict[tuple[str, str], list[Document]] = {}
        for d in self.retriever.documents:
            parts = d.id.split(":", 2)
            if len(parts) >= 2:
                self.docs_by_key.setdefault((parts[0], parts[1]), []).append(d)

        # Build searchable entity alias table across artifacts, people, and museums
        self.aliases: list[tuple[str, tuple[str, str], str]] = []
        for kind, store, id_f, name_f in (
            ("artifact", self.artifacts, "artifact_id", "artifact_name"),
            ("person", self.people, "person_id", "person_name"),
            ("museum", self.museums, "museum_id", "museum_name"),
        ):
            for key, row in store.items():
                title = str(row.get(name_f) or "").strip()
                if not title:
                    continue
                names = [title, *ENTITY_ALIASES.get(title, ())]
                short = re.sub(r"\s*\([^)]*\)", "", title).strip()
                if short and short != title:
                    names.append(short)
                for candidate in names:
                    norm = security_normalize(candidate)
                    if norm:
                        self.aliases.append((norm, (kind, key), title))
        self.aliases.sort(key=lambda item: (-len(item[0]), item[0]))

    def _persona_meta(self, person_id: str | None, artifact_id: str | None) -> tuple[str, str, str]:
        if person_id and person_id in self.people:
            p = self.people[person_id]
            return "person", str(p.get("person_name") or ""), str(p.get("persona_gender") or "neutral")
        if artifact_id and artifact_id in self.artifacts:
            return "guide", "Udjat Museum Guide", "neutral"
        return "guide", "Udjat Museum Guide", "neutral"

    def ask(
        self,
        question: str,
        *,
        artifact_id: str | None = None,
        museum_id: str | None = None,
        person_id: str | None = None,
        previous_artifact: str | None = None,
        language: str = "auto",
    ) -> Reply:
        question = (question or "").strip()
        if not question or len(question) > 1200:
            raise ValueError("Enter a question containing 1 to 1200 characters")
        lang = language_of(question, language)
        persona, persona_name, persona_gender = self._persona_meta(person_id, artifact_id)

        sec = check_input_security(question, self.hf_guard)
        if sec:
            return Reply(sec, MESSAGES[lang][sec], lang, persona=persona, persona_name=persona_name, persona_gender=persona_gender)

        # Strip optional "(Entity Name)" suffix when checking smalltalk/greetings
        clean_q = security_normalize(re.sub(r"\s*\([^)]*\)\s*$", "", question))
        if _GREETING_RE.match(clean_q):
            if persona == "person":
                p = self.people[person_id]
                text = (
                    f"أهلاً بك! أنا {p['person_name']}، {p.get('role') or 'من شخصيات تاريخ مصر'}. اسألني عن حياتي أو عصري أو الآثار المرتبطة بي."
                    if lang == "ar"
                    else f"Greetings! I am {p['person_name']}" + (f", {p['role']}" if p.get("role") else "") + ". Ask me about my life, my era, or the collection."
                )
            elif artifact_id and artifact_id in self.artifacts:
                aname = self.artifacts[artifact_id]["artifact_name"]
                text = (
                    f"مرحباً! بصفتي مرشدك المتحفي، يسعدني إخبارك عن {aname}. ماذا تود أن تعرف؟"
                    if lang == "ar"
                    else f"Hello! As your museum guide, I'd be happy to explain {aname}. What would you like to know?"
                )
            else:
                text = (
                    "مرحباً! أنا مرشد أوجات المتحفي. يمكنك سؤالي عن المتاحف والآثار والشخصيات التاريخية والتذاكر والفنادق والمطاعم والأنشطة القريبة."
                    if lang == "ar"
                    else "Hello! I am the Udjat Museum Guide. Ask me about Egypt's museums, artifacts, historical figures, tickets, or nearby hotels, restaurants, and activities."
                )
            return Reply("greeting", text, lang, persona=persona, persona_name=persona_name, persona_gender=persona_gender, speech_text=prepare_speech_text(text, lang))

        if _HOW_ARE_YOU_RE.match(clean_q):
            if persona == "person":
                p = self.people[person_id]
                short_name = p["person_name"].split("(")[0].strip()
                role = p.get("role") or ""
                if "life" in clean_q:
                    about = normal_space(p.get("about", ""))
                    body = _first_person_rewrite(p["person_name"], role, about)
                    text = f"أنا {short_name}. {about}" if lang == "ar" else f"Great question! {body}"
                else:
                    text = (
                        f"أنا بخير والحمد لله، شكراً لسؤالك! أنا {short_name}" + (f"، {role}" if role else "") + ". كيف أساعدك في استكشاف عصري وآثار مصر؟"
                        if lang == "ar"
                        else f"I am doing great, thank you for asking! I am {short_name}" + (f", {role}" if role else "") + ". What would you like to ask me about my life or Egypt's heritage?"
                    )
            elif artifact_id and artifact_id in self.artifacts:
                aname = self.artifacts[artifact_id]["artifact_name"]
                text = (
                    f"أنا بخير، شكراً لسؤالك! بصفتي مرشدك المتحفي، يسعدني إخبارك بكل تفاصيل {aname}."
                    if lang == "ar"
                    else f"I'm doing great, thank you! As your museum guide, I'm ready to answer anything about {aname}."
                )
            else:
                text = (
                    "أنا بخير، شكراً لسؤالك! أنا مرشد أوجات المتحفي، كيف أساعدك اليوم؟"
                    if lang == "ar"
                    else "I'm doing great, thank you for asking! As your Udjat Museum Guide, what would you like to explore today?"
                )
            return Reply("answer", text, lang, persona=persona, persona_name=persona_name, persona_gender=persona_gender, speech_text=prepare_speech_text(text, lang))

        if _THANKS_RE.match(clean_q):
            text = (
                "على الرحب والسعة! يسعدني دائماً إرشادك."
                if lang == "ar"
                else ("You are most welcome! Ask me more whenever you wish." if persona == "person" else "You're very welcome! Feel free to ask about any artifact, museum, restaurant, or hotel.")
            )
            return Reply("greeting", text, lang, persona=persona, persona_name=persona_name, persona_gender=persona_gender, speech_text=prepare_speech_text(text, lang))

        if _BYE_RE.match(clean_q):
            text = (
                "إلى اللقاء! أتمنى لك رحلة سعيدة بين كنوز مصر."
                if lang == "ar"
                else "Farewell for now! May your journey through Egypt's heritage be unforgettable."
            )
            return Reply("greeting", text, lang, persona=persona, persona_name=persona_name, persona_gender=persona_gender, speech_text=prepare_speech_text(text, lang))

        if _OFF_TOPIC_DOMAINS_RE.search(security_normalize(question)):
            return Reply("out_of_scope", MESSAGES[lang]["out_of_scope"], lang, persona=persona, persona_name=persona_name, persona_gender=persona_gender)

        # Try Hugging Face LLM generator if configured
        if self.generator is not None and getattr(self.generator, "enabled", True):
            hf_reply = self._try_llm(question, lang, artifact_id, museum_id, person_id, persona, persona_name, persona_gender)
            if hf_reply is not None:
                return hf_reply

        # Intelligent grounded fallback engine (handles typos, false premises, personas, Arabic/English, all 7 domains)
        return self._grounded_answer(
            question, lang, artifact_id=artifact_id, museum_id=museum_id, person_id=person_id,
            previous_artifact=previous_artifact, persona=persona, persona_name=persona_name, persona_gender=persona_gender,
        )

    def _try_llm(self, question, lang, artifact_id, museum_id, person_id, persona, persona_name, persona_gender) -> Reply | None:
        try:
            hits = self.retriever.search(question, artifact_id=artifact_id, museum_id=museum_id, person_id=person_id, top_k=6)
            if not hits:
                hits = self.retriever.search(question, top_k=6)
            if not hits:
                return None
            evidence = [{"doc_id": h.document.id, "title": h.document.title, "text": h.document.text} for h in hits]
            payload = {
                "question": question,
                "language": lang,
                "persona_mode": persona,
                "selected_person": self.people.get(person_id, {}).get("person_name") if person_id else None,
                "selected_artifact": self.artifacts.get(artifact_id, {}).get("artifact_name") if artifact_id else None,
                "selected_museum": self.museums.get(museum_id, {}).get("museum_name") if museum_id else None,
                "evidence": evidence,
            }
            parsed = parse_json(self.generator.complete(ANSWER_PROMPT, json.dumps(payload, ensure_ascii=False), 700))
            if parsed.get("status") != "answer":
                return None
            sentences = parsed.get("sentences") or []
            if not isinstance(sentences, list) or not 1 <= len(sentences) <= 5:
                return None
            doc_map = {h.document.id: h.document for h in hits}
            citations: dict[tuple[str, str], dict[str, Any]] = {}
            texts = []
            for sent in sentences:
                stext = str(sent.get("text") or "").strip()
                refs = sent.get("evidence") or []
                if not stext:
                    return None
                for ref in refs:
                    doc = doc_map.get(ref.get("doc_id"))
                    quote = normal_space(str(ref.get("quote") or ""))
                    if not doc or len(quote) < 6 or quote.casefold() not in normal_space(doc.text).casefold():
                        return None
                    citations[(doc.id, quote)] = {"doc_id": doc.id, "title": doc.title, "sources": doc.sources, "quote": quote}
                texts.append(stext)
            if not citations and parsed.get("status") == "answer" and len(texts) > 1:
                return None
            answer_text = " ".join(texts)
            if check_output_security(answer_text):
                return Reply("blocked", MESSAGES[lang]["blocked"], lang, persona=persona, persona_name=persona_name, persona_gender=persona_gender)
            return Reply(
                "answer", answer_text, lang, list(citations.values()),
                persona=persona, persona_name=persona_name, persona_gender=persona_gender,
                speech_text=prepare_speech_text(answer_text, lang),
            )
        except Exception:
            return None

    def _resolve_target(self, question: str, artifact_id: str | None, museum_id: str | None, person_id: str | None, previous_artifact: str | None) -> tuple[str, str] | None:
        if person_id and person_id in self.people:
            # Allow explicit override if visitor specifically asks about a named museum/artifact, else stay on person
            matched = self._find_entity_in_text(question)
            if matched and matched != ("person", person_id) and matched[0] == "person":
                return matched
            return ("person", person_id)
        if artifact_id and artifact_id in self.artifacts:
            matched = self._find_entity_in_text(question)
            if matched and matched != ("artifact", artifact_id) and not any(w in question.lower() for w in ("you", "your", "this", "it", "هذا", "هذه")):
                return matched
            return ("artifact", artifact_id)
        if museum_id and museum_id in self.museums:
            matched = self._find_entity_in_text(question)
            if matched and matched[0] in {"artifact", "person", "museum"}:
                return matched
            return ("museum", museum_id)
        matched = self._find_entity_in_text(question)
        if matched:
            return matched
        if previous_artifact and previous_artifact in self.artifacts:
            return ("artifact", previous_artifact)
        return None

    def _find_entity_in_text(self, question: str) -> tuple[str, str] | None:
        q_norm = security_normalize(question)
        # 1. Exact alias containment
        for alias, target, _ in self.aliases:
            if re.search(rf"(?<!\w){re.escape(alias)}(?!\w)", q_norm):
                return target
        # 2. Fuzzy token-window matching for misspellings (e.g., "tutankamon swrod", "dendara zodiack")
        q_words = _norm_tokens(question)
        if not q_words:
            return None
        best_score, best_target = 0.0, None
        q_joined = " ".join(q_words)
        for alias, target, _ in self.aliases:
            if len(alias) < 4:
                continue
            a_words = [w for w in alias.split() if w not in _STOPWORDS]
            if not a_words:
                continue
            # Compare sliding windows or whole token similarity
            score = _fuzzy_score(q_joined, alias)
            for aw in a_words:
                if len(aw) >= 4:
                    best_tok = max((_fuzzy_score(qw, aw) for qw in q_words), default=0.0)
                    if best_tok >= 0.80:
                        score = max(score, best_tok * (0.85 if len(a_words) > 1 else 0.98))
            if len(a_words) >= 2:
                overlap = sum(1 for aw in a_words if any(_fuzzy_score(qw, aw) >= 0.78 for qw in q_words))
                score = max(score, overlap / len(a_words))
            if score > best_score:
                best_score, best_target = score, target
        return best_target if best_score >= 0.76 else None

    def _cite(self, doc: Document | None, quote: str, citations: list[dict]) -> None:
        if doc is None:
            return
        q = normal_space(quote)
        if not q or contains_profanity(q):
            return
        if q.casefold() not in normal_space(doc.text).casefold():
            q = normal_space(doc.text)[:240]
        if not any(c["doc_id"] == doc.id and c["quote"] == q for c in citations):
            citations.append({"doc_id": doc.id, "title": doc.title, "sources": doc.sources, "quote": q})

    def _answer_place_domain(self, question: str, domain: str, museum_id: str | None, lang: str, persona: str, persona_name: str, persona_gender: str) -> Reply:
        q_norm = security_normalize(question)
        # Try to detect city or museum from question if museum_id not given
        if not museum_id:
            for alias, target, _ in self.aliases:
                if target[0] == "museum" and re.search(rf"(?<!\w){re.escape(alias)}(?!\w)", q_norm):
                    museum_id = target[1]
                    break
        hits = self.retriever.search(question, museum_id=museum_id, kinds={domain}, top_k=5)
        if not hits and museum_id:
            hits = [SearchHit(d, 1.0) for d in self.extra_docs if d.kind == domain and museum_id in d.museum_ids][:5]
        if not hits:
            hits = self.retriever.search(question, kinds={domain}, top_k=5)
        if not hits:
            return Reply("insufficient", MESSAGES[lang]["insufficient"], lang, persona=persona, persona_name=persona_name, persona_gender=persona_gender)

        citations: list[dict] = []
        items = []
        for h in hits[:3]:
            self._cite(h.document, h.document.text[:220], citations)
            items.append(h.document.title)
        label_en = {"hotel": "hotels", "restaurant": "restaurants", "attraction": "nearby activities and attractions"}[domain]
        label_ar = {"hotel": "الفنادق", "restaurant": "المطاعم", "attraction": "الأنشطة والمعالم القريبة"}[domain]
        museum_note = f" near {self.museums[museum_id]['museum_name']}" if museum_id in self.museums else ""
        if lang == "ar":
            text = f"بصفتي مرشدك المتحفي، إليك أبرز {label_ar} المسجلة لدينا: {'، '.join(items)}. {hits[0].document.text}"
        else:
            text = f"As your museum guide, here are top recorded {label_en}{museum_note}: {', '.join(items)}. {hits[0].document.text}"
        return Reply("answer", text, lang, citations, persona=persona, persona_name=persona_name, persona_gender=persona_gender, speech_text=prepare_speech_text(text, lang))

    def _grounded_answer(
        self,
        question: str,
        lang: str,
        *,
        artifact_id: str | None,
        museum_id: str | None,
        person_id: str | None,
        previous_artifact: str | None,
        persona: str,
        persona_name: str,
        persona_gender: str,
    ) -> Reply:
        q_low = security_normalize(question)

        # Multi-domain intent detection: hotels, restaurants, attractions/activities
        if re.search(r"\b(?:hotels?|stay|accommodat|sleep|room|فندق|فنادق|اقامة)\b", q_low):
            return self._answer_place_domain(question, "hotel", museum_id, lang, persona, persona_name, persona_gender)
        if re.search(r"\b(?:restaurants?|eat|food|dining|lunch|dinner|cafe|مطعم|مطاعم|اكل|طعام)\b", q_low):
            return self._answer_place_domain(question, "restaurant", museum_id, lang, persona, persona_name, persona_gender)
        if re.search(r"\b(?:activit|attractions?|things\s+to\s+see|things\s+to\s+do|sightseeing|انشطة|نشاط|معالم|اماكن\s+قريبة)\b", q_low):
            return self._answer_place_domain(question, "attraction", museum_id, lang, persona, persona_name, persona_gender)

        target = self._resolve_target(question, artifact_id, museum_id, person_id, previous_artifact)
        if not target:
            # Hybrid search fallback across museums/artifacts/people
            hits = self.retriever.search(question, top_k=3)
            if hits and hits[0].score >= 1.2:
                top_doc = hits[0].document
                parts = top_doc.id.split(":")
                if parts[0] in {"artifact", "person", "museum"}:
                    target = (parts[0], parts[1])

        if not target:
            # Check if it's a clearly non-museum factual question vs missing museum data
            if any(w in q_low for w in ("museum", "pyramid", "pharaoh", "egypt", "temple", "tomb", "artifact", "statue", "mummy", "متحف", "هرم", "فرعون", "معبد", "مومياء", "اثر")):
                return Reply("insufficient", MESSAGES[lang]["insufficient"], lang, persona=persona, persona_name=persona_name, persona_gender=persona_gender)
            return Reply("out_of_scope", MESSAGES[lang]["out_of_scope"], lang, persona=persona, persona_name=persona_name, persona_gender=persona_gender)

        kind, key = target
        citations: list[dict] = []
        docs = self.docs_by_key.get((kind, key), [])
        primary_doc = docs[0] if docs else None

        # Ticket query for a museum (or artifact's museum)
        if re.search(r"\b(?:tickets?|price|cost|admission|entry|fee|تذكرة|تذاكر|سعر|دخول)\b", q_low):
            mid = key if kind == "museum" else (self.artifacts.get(key, {}).get("museum_id") if kind == "artifact" else None)
            if mid and mid in self.tickets:
                t = self.tickets[mid]
                tdoc = (self.docs_by_key.get(("ticket", mid)) or [None])[0]
                self._cite(tdoc, f"last_checked: {t['last_checked']}", citations)
                mname = self.museums.get(mid, {}).get("museum_name", mid)
                if lang == "ar":
                    text = (
                        f"بصفتي مرشدك المتحفي، حسب سجل الأسعار بتاريخ {t['last_checked']} لـ {mname}: "
                        f"تذكرة المصري البالغ {t.get('egyptian_adult')} {t['currency']} (الطالب {t.get('egyptian_student')})، "
                        f"والأجنبي البالغ {t.get('foreign_adult')} {t['currency']} (الطالب {t.get('foreign_student')})."
                    )
                else:
                    text = (
                        f"As your museum guide, as recorded on {t['last_checked']} for {mname}: "
                        f"Egyptian adult admission is {t['currency']} {t.get('egyptian_adult')} (student {t.get('egyptian_student')}), "
                        f"and foreign adult admission is {t['currency']} {t.get('foreign_adult')} (student {t.get('foreign_student')})."
                    )
                return Reply("answer", text, lang, citations, persona=persona, persona_name=persona_name, persona_gender=persona_gender, speech_text=prepare_speech_text(text, lang))

        if kind == "person":
            p = self.people[key]
            persona, persona_name, persona_gender = "person", p["person_name"], str(p.get("persona_gender") or "neutral")
            about = normal_space(p.get("about", ""))
            self._cite(primary_doc, about[:220] if about else primary_doc.text[:220], citations)
            # Check misconception against person (e.g., wrong dynasty/role)
            correction = self._check_person_misconception(q_low, p, lang)
            if correction:
                return Reply("answer", correction, lang, citations, persona=persona, persona_name=persona_name, persona_gender=persona_gender, speech_text=prepare_speech_text(correction, lang))
            if re.search(r"\b(?:when|born|birth|died|death|reign|dynasty|متى|ولد|وفاة|حكم|اسرة)\b", q_low):
                bits = [b for b in (
                    f"dynasty: {p['dynasty']}" if p.get("dynasty") else "",
                    f"reign: {p['reign_text']}" if p.get("reign_text") else "",
                    f"born: {p['birth_text']}" if p.get("birth_text") else "",
                    f"died: {p['death_text']}" if p.get("death_text") else "",
                ) if b]
                if bits:
                    self._cite(primary_doc, f"dynasty: {p['dynasty']}" if p.get("dynasty") else about[:180], citations)
                    text = (
                        f"أنا {p['person_name']}. تشير السجلات التاريخية إلى: {'، '.join(bits)}."
                        if lang == "ar"
                        else f"I am {p['person_name']}. According to the historical records: {'; '.join(bits)}."
                    )
                    return Reply("answer", text, lang, citations, persona=persona, persona_name=persona_name, persona_gender=persona_gender, speech_text=prepare_speech_text(text, lang))
            if lang == "ar":
                text = f"أنا {p['person_name']} ({p.get('role') or 'شخصية تاريخية'}). {about}"
            else:
                text = _first_person_rewrite(p["person_name"], p.get("role", ""), about)
            return Reply("answer", text, lang, citations, persona=persona, persona_name=persona_name, persona_gender=persona_gender, speech_text=prepare_speech_text(text, lang))

        if kind == "museum":
            m = self.museums[key]
            self._cite(primary_doc, f"address: {m['address']}", citations)
            if re.search(r"\b(?:where|address|located|city|map|اين|عنوان|موقع|مدينة)\b", q_low):
                text = (
                    f"بصفتي مرشدك المتحفي، يقع {m['museum_name']} في {m.get('city')} ({m.get('governorate')})، والعنوان المسجل هو: {m['address']}."
                    if lang == "ar"
                    else f"As your museum guide, {m['museum_name']} is located in {m.get('city')}, {m.get('governorate')}. Recorded address: {m['address']}."
                )
            else:
                text = (
                    f"بصفتي مرشدك المتحفي، يقع {m['museum_name']} في {m.get('city')}، ويضم {m.get('artifact_count', 0)} قطعة أثرية و{m.get('person_count', 0)} شخصية مسجلة."
                    if lang == "ar"
                    else f"As your museum guide, {m['museum_name']} is in {m.get('city')}, {m.get('governorate')} ({m['address']}), with {m.get('artifact_count', 0)} cataloged artifacts and {m.get('person_count', 0)} historical figures."
                )
            return Reply("answer", text, lang, citations, persona="guide", persona_name="Udjat Museum Guide", persona_gender="neutral", speech_text=prepare_speech_text(text, lang))

        # Artifact (answered as Museum Guide!)
        a = self.artifacts[key]
        mname = self.museums.get(str(a.get("museum_id", "")), {}).get("museum_name", "")
        about = normal_space(a.get("about", ""))
        self._cite(primary_doc, about[:220] if about else (primary_doc.text[:220] if primary_doc else ""), citations)

        # Check for false premise / incorrect question assumptions first
        correction = self._check_artifact_misconception(q_low, a, mname, docs, citations, lang)
        if correction:
            return Reply("answer", correction, lang, citations, persona="guide", persona_name="Udjat Museum Guide", persona_gender="neutral", speech_text=prepare_speech_text(correction, lang))

        # Specific field answers (with helpful fallback if a field like creator is missing!)
        if re.search(r"\b(?:material|made\s+of|made\s+from|composed|مادة|مصنوع|مما\s+صنع|مم\s+صنع)\b", q_low):
            if a.get("material"):
                self._cite(primary_doc, f"material: {a['material']}", citations)
                text = (
                    f"بصفتي مرشدك المتحفي، القطعة «{a['artifact_name']}» مصنوعة من: {a['material']}."
                    if lang == "ar"
                    else f"As your museum guide, {a['artifact_name']} is recorded as being made of {a['material']}."
                )
                return Reply("answer", text, lang, citations, persona="guide", persona_name="Udjat Museum Guide", persona_gender="neutral", speech_text=prepare_speech_text(text, lang))

        if re.search(r"\b(?:who\s+(?:made|created|built|carved|crafted)|creator|builder|architect|من\s+(?:صنع|بنى))\b", q_low):
            if a.get("creator"):
                self._cite(primary_doc, f"creator: {a['creator']}", citations)
                text = (
                    f"بصفتي مرشدك المتحفي، المسجل كصانع أو منشئ لـ «{a['artifact_name']}» هو: {a['creator']}."
                    if lang == "ar"
                    else f"As your museum guide, the recorded creator for {a['artifact_name']} is {a['creator']}."
                )
                return Reply("answer", text, lang, citations, persona="guide", persona_name="Udjat Museum Guide", persona_gender="neutral", speech_text=prepare_speech_text(text, lang))
            # Creator unrecorded: explain clearly instead of failing silently!
            extras = [x for x in (
                f"dated {a['creation_date_text']}" if a.get("creation_date_text") else "",
                f"made of {a['material']}" if a.get("material") else "",
                f"found at {a['findspot']}" if a.get("findspot") else "",
            ) if x]
            text = (
                f"بصفتي مرشدك المتحفي، اسم الصانع غير مسجل في السجلات لـ «{a['artifact_name']}»، لكن السجل يذكر أنها {'; '.join(extras) or about}."
                if lang == "ar"
                else f"As your museum guide, the individual maker of {a['artifact_name']} is not recorded in our catalog, though the records note it is {', '.join(extras)}."
            )
            return Reply("answer", text, lang, citations, persona="guide", persona_name="Udjat Museum Guide", persona_gender="neutral", speech_text=prepare_speech_text(text, lang))

        if re.search(r"\b(?:where|findspot|found|original|located|displayed|museum|اين|عثر|الاصل|يعرض|متحف)\b", q_low):
            parts = []
            if a.get("findspot"):
                self._cite(primary_doc, f"findspot: {a['findspot']}", citations)
                parts.append(f"recorded findspot: {a['findspot']}")
            if mname:
                parts.append(f"cataloged under {mname}")
            found_orig = re.search(r"\boriginal now in ([^)]+)\)", a.get("findspot", ""), re.I)
            if found_orig:
                parts.append(f"with the original currently held in {found_orig.group(1)}")
            if parts:
                text = (
                    f"بصفتي مرشدك المتحفي، حول «{a['artifact_name']}»: {'; '.join(parts)}."
                    if lang == "ar"
                    else f"As your museum guide, regarding {a['artifact_name']}: {'; '.join(parts)}."
                )
                return Reply("answer", text, lang, citations, persona="guide", persona_name="Udjat Museum Guide", persona_gender="neutral", speech_text=prepare_speech_text(text, lang))

        if re.search(r"\b(?:when|date|dynasty|built|made|created|age|period|متى|تاريخ|اسرة|عصر)\b", q_low):
            bits = [x for x in (a.get("creation_date_text"), a.get("dynasty")) if x]
            if bits:
                text = (
                    f"بصفتي مرشدك المتحفي، يعود تاريخ «{a['artifact_name']}» وفق السجلات إلى: {' — '.join(bits)}."
                    if lang == "ar"
                    else f"As your museum guide, {a['artifact_name']} is dated in our records to {', '.join(bits)}."
                )
                return Reply("answer", text, lang, citations, persona="guide", persona_name="Udjat Museum Guide", persona_gender="neutral", speech_text=prepare_speech_text(text, lang))

        # Default Museum Guide summary
        lead = re.split(r"(?<=[.!?])\s+(?=[A-Z])", about, maxsplit=2)
        summary = " ".join(lead[:2]).strip()
        if lang == "ar":
            text = f"بصفتي مرشدك المتحفي، إليك ما ورد في السجلات عن «{a['artifact_name']}»" + (f" ({mname})" if mname else "") + f": {summary}"
        else:
            text = f"As your museum guide, here is what our records show for {a['artifact_name']}" + (f" at {mname}" if mname else "") + f": {summary}"
        return Reply("answer", text, lang, citations, persona="guide", persona_name="Udjat Museum Guide", persona_gender="neutral", speech_text=prepare_speech_text(text, lang))

    def _check_artifact_misconception(self, q_low: str, a: dict[str, Any], mname: str, docs: list[Document], citations: list[dict], lang: str) -> str | None:
        doc = docs[0] if docs else None
        actual_mat = (a.get("material") or "").strip()
        if actual_mat:
            for mat in _MATERIAL_WORDS:
                if re.search(rf"\b{re.escape(mat)}\b", q_low) and mat not in actual_mat.lower() and mat not in (a.get("about") or "").lower():
                    self._cite(doc, f"material: {actual_mat}", citations)
                    if lang == "ar":
                        return f"بصفتي مرشدك المتحفي، هذا غير دقيق: «{a['artifact_name']}» ليست مصنوعة من {mat}، بل توثّق السجلات أنها مصنوعة من {actual_mat}."
                    return f"As your museum guide, that isn't quite right — our records do not list {mat} for {a['artifact_name']}; it is recorded as made of {actual_mat}."

        combined_record = " ".join(str(a.get(k) or "") for k in ("artifact_name", "creator", "about", "findspot", "dynasty")).lower()
        for person_ref in _ASSERTED_PEOPLE:
            if re.search(rf"\b{re.escape(person_ref)}\b", q_low) and person_ref not in combined_record:
                facts = [x for x in (
                    f"creator: {a['creator']}" if a.get("creator") else "",
                    f"date: {a['creation_date_text']}" if a.get("creation_date_text") else "",
                    f"dynasty: {a['dynasty']}" if a.get("dynasty") else "",
                ) if x]
                summary = "; ".join(facts) if facts else (a.get("about") or "")[:180]
                if lang == "ar":
                    return f"بصفتي مرشدك المتحفي، هذا الافتراض غير صحيح: لا تربط السجلات بين «{a['artifact_name']}» و{person_ref}، بل تُنسب السجلات إليها: {summary}."
                return f"As your museum guide, that assumption does not match the museum records: {a['artifact_name']} is not attributed to {person_ref.title()}; the records state {summary}."

        # Check wrong location assumption (e.g. "is the original Dendera Zodiac in Egypt / Cairo / Dendera?")
        found_orig = re.search(r"\boriginal now in ([^)]+)\)", a.get("findspot", ""), re.I)
        if found_orig and any(place in q_low for place in ("cairo", "egypt", "dendera", "giza", "alexandria", "مصر", "القاهرة", "دندرة")):
            if found_orig.group(1).lower() not in q_low:
                self._cite(doc, found_orig.group(0), citations)
                if lang == "ar":
                    return f"بصفتي مرشدك المتحفي، للتوضيح: عُثر على {a['artifact_name']} في الأصل بـ {a.get('findspot')}, والقطعة الأصلية موجودة حالياً في {found_orig.group(1)}."
                return f"As your museum guide, to clarify: while {a['artifact_name']} originated at {a.get('findspot')}, the records explicitly note that the original is now in {found_orig.group(1)}."
        return None

    def _check_person_misconception(self, q_low: str, p: dict[str, Any], lang: str) -> str | None:
        combined = " ".join(str(p.get(k) or "") for k in ("person_name", "role", "dynasty", "about")).lower()
        if any(w in q_low for w in ("roman emperor", "greek", "french", "british")) and not any(w in combined for w in ("roman", "greek", "ptolemaic", "french", "british")):
            if lang == "ar":
                return f"أنا {p['person_name']}. هذا الوصف غير دقيق؛ تذكر السجلات أنني {p.get('role') or 'من حكام مصر'} ({p.get('dynasty') or ''})."
            return f"I am {p['person_name']}. That description is mistaken — the historical records identify me as {p.get('role') or 'a figure of Egypt'}" + (f" ({p['dynasty']})" if p.get("dynasty") else "") + "."
        return None
