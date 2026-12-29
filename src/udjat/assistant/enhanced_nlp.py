"""Enhanced Hybrid RAG + Hugging Face + Persona + Multi-Domain Museum NLP Engine."""
from __future__ import annotations

from collections import OrderedDict
from dataclasses import dataclass
from difflib import SequenceMatcher
import csv
from functools import lru_cache
import json
import math
import os
from pathlib import Path
import re
from threading import Lock
from typing import Any
from urllib.error import URLError
from urllib.request import Request, urlopen

from .museum_chat import (
    ANSWER_PROMPT,
    MESSAGES,
    Document,
    Knowledge,
    Reply,
    language_of,
    normal_space,
    parse_json,
    prepare_speech_text,
    source_urls,
)
from .nlp_trainer import (
    IntentPrediction,
    TrainedMuseumNLP,
    get_trained_nlp,
    strip_parenthetical_entity,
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
    r"\b(?:spaghetti|pasta|pizza|lasagna|cake|cupcake|brownie|cookie|pancake|muffin|pastry|dessert\s+recipe|"
    r"recipe(?:\s+for)?|ingredients?\s+for|bake\s+(?:a|an|some)|baking|cook(?:ing)?\s+(?:a|an|some)?|"
    r"python\s+code|javascript|java\s+code|c\+\+|html\s+code|css\s+code|programming|coding|debug|"
    r"bitcoin|ethereum|crypto|stock\s+market|forex|homework|calculus|algebra|solve\s+equation|"
    r"football\s+match|premier\s+league|champions\s+league|movie\s+review|song\s+lyrics)\b|"
    r"(?:مكرونة|سباجيتي|بيتزا|كيك(?:ة)?|تورتة|وصفة(?:\s+طبخ|\s+عمل)?|طبخ|مخبوزات|برمجة|بايثون|بيتكوين|اسهم|مباراة\s+كرة)",
    re.I,
)
_GREETING_RE = re.compile(
    r"^(?:hi|hello|hey|good\s+(?:morning|afternoon|evening)|greetings|marhaba|ahlan|salam|السلام\s+عليكم|مرحبا|اهلا(?:\s+بك)?|صباح\s+الخير|مساء\s+الخير)[!.,\s]*$",
    re.I,
)
_HOW_ARE_YOU_RE = re.compile(
    r"^(?:how\s+are\s+you(?:\s+doing|\s+today)?|how\s+do\s+you\s+do|how(?:'s|\s+is)\s+it\s+going|how\s+have\s+you\s+been|what(?:'s|\s+is)\s+up|are\s+you\s+(?:ok|okay|well|good|alive|dead)|how\s+was\s+your\s+(?:day|life)|ازيك|عامل\s+ايه|عامله\s+ايه|اخبارك(?:\s+ايه)?|كيف\s+حالك)[?!.,\s]*$",
    re.I,
)
_JOKE_RE = re.compile(
    r"\b(?:tell\s+(?:me\s+)?(?:a\s+)?joke|make\s+me\s+laugh|something\s+funny|got\s+any\s+jokes?)\b|"
    r"(?:نكتة|احكي\s+نكتة|ضحكني)",
    re.I,
)
_THANKS_RE = re.compile(r"^(?:thanks?(?:\s+you)?(?:\s+(?:so|very)\s+much)?|thx|shukran|شكرا(?:\s+جزيلا)?|متشكر|تسلم)[!.,\s]*$", re.I)
_BYE_RE = re.compile(r"^(?:bye|goodbye|see\s+you(?:\s+later)?|farewell|مع\s+السلامه|وداعا)[!.,\s]*$", re.I)

_TOPIC_KEYWORDS = {
    "battle": ("battle", "battles", "war", "wars", "fought", "fight", "campaign", "campaigns", "military", "army", "hyksos", "kadesh", "conquer", "conquered", "victory", "treaty", "defeated", "expelled", "drove", "معركة", "معارك", "حرب", "حروب", "جيش", "حملة"),
    "family": ("family", "related", "relative", "relatives", "wife", "wives", "husband", "son", "sons", "daughter", "daughters", "children", "child", "father", "mother", "parents", "brother", "brothers", "sister", "sisters", "sibling", "siblings", "married", "marry", "spouse", "ancestor", "ancestors", "descendant", "descendants", "lineage", "عائلة", "اسرة", "اقارب", "قريب", "قرابة", "زوجة", "زوج", "ابن", "ابنة", "ابناء", "اب", "ام", "اخ", "اخت"),
    "tomb": ("tomb", "buried", "burial", "mummy", "sarcophagus", "coffin", "grave", "kv", "valley of the kings", "مقبرة", "دفن", "مومياء", "تابوت"),
    "monument": ("built", "build", "temple", "temples", "pyramid", "monument", "monuments", "statue", "statues", "constructed", "بنى", "معبد", "هرم", "تماثيل"),
    "artifact": ("artifact", "artifacts", "treasure", "treasures", "relic", "relics", "object", "objects", "exhibit", "collection", "belong", "اثار", "آثار", "قطع", "مقتنيات", "كنوز"),
}


def _norm_tokens(text: str) -> list[str]:
    norm = security_normalize(text)
    words = re.findall(r"[\w]+", norm)
    return [w for w in words if w not in _STOPWORDS and len(w) > 1]


def _ar_variants_text(norm_text: str) -> str:
    """Append prefix-stripped Arabic word variants so `\\b...\\b` patterns match ال/و/ب/ل-prefixed words."""
    extra: list[str] = []
    for tok in re.findall(r"[\u0600-\u06ff]+", norm_text):
        for pfx in ("وال", "بال", "كال", "فال", "لل", "ال"):
            if tok.startswith(pfx) and len(tok) - len(pfx) >= 3:
                extra.append(tok[len(pfx):])
                break
        if tok.startswith("و") and len(tok) >= 4:
            extra.append(tok[1:])
    return " ".join(extra)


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
        self._title_norms: list[str] = [security_normalize(d.title) for d in self.documents]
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
        self._vocab_by_len: dict[int, list[str]] = {}
        for tok in self._df:
            self._vocab_by_len.setdefault(len(tok), []).append(tok)

    def _fuzzy_vocab_matches(self, tok: str) -> list[str]:
        """Find vocabulary close spellings once per query token rather than per document."""
        if len(tok) < 3:
            return []
        matches: list[str] = []
        tlen = len(tok)
        for length in range(max(2, tlen - 3), tlen + 4):
            for cand in self._vocab_by_len.get(length, ()):
                if _fuzzy_score(tok, cand) >= 0.8:
                    matches.append(cand)
        return matches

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
        target_museum = self.knowledge.artifacts.get(artifact_id, {}).get("museum_id") if artifact_id else None

        # Precompute IDF and fuzzy vocab expansions once per query token
        token_specs: list[tuple[str, float, list[str]]] = []
        for tok in q_tokens:
            df = self._df.get(tok, 0)
            fuzzy_cands = [] if df else self._fuzzy_vocab_matches(tok)
            eff_df = df or 1
            idf = math.log(1 + (n_docs - eff_df + 0.5) / (eff_df + 0.5))
            token_specs.append((tok, idf, fuzzy_cands))

        for idx, doc in enumerate(self.documents):
            if kinds and doc.kind not in kinds:
                continue
            if museum_id and museum_id not in doc.museum_ids:
                continue
            if artifact_id and artifact_id not in doc.artifact_ids:
                if doc.kind not in {"museum", "ticket"} or target_museum not in doc.museum_ids:
                    continue
            if person_id and not (doc.kind == "person" and doc.id.startswith(f"person:{person_id}:")) and not (
                doc.kind == "relationship" and doc.id.startswith(f"relationship:{person_id}-")
            ):
                continue

            tf_map = self._tf[idx]
            dl = max(1, len(self._doc_tokens[idx]))
            bm25 = 0.0
            k1, b = 1.4, 0.75
            denom_base = k1 * (1 - b + b * dl / self._avg_len)
            for tok, idf, fuzzy_cands in token_specs:
                freq = tf_map.get(tok, 0)
                if not freq and fuzzy_cands:
                    for cand in fuzzy_cands:
                        dfreq = tf_map.get(cand, 0)
                        if dfreq:
                            freq = max(freq, dfreq * 0.75)
                if freq:
                    bm25 += idf * (freq * (k1 + 1)) / (freq + denom_base)

            title_norm = self._title_norms[idx]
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


def _chunk_words(text: str, words: int = 140, overlap: int = 25):
    tokens = text.split()
    for start in range(0, len(tokens), words - overlap):
        yield " ".join(tokens[start:start + words])
        if start + words >= len(tokens):
            break


@lru_cache(maxsize=1)
def _load_wiki_articles() -> dict[str, str]:
    """Load cached Wikipedia full extracts from Data/files when available."""
    files_dir = Path(__file__).resolve().parents[3] / "Data" / "files"
    if not files_dir.is_dir():
        return {}
    by_title: dict[str, str] = {}
    wiki_cache = files_dir / "_cache" / "wikipedia"
    if wiki_cache.is_dir():
        for path in wiki_cache.glob("*.json"):
            try:
                data = json.loads(path.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                continue
            for page in (data.get("query") or {}).get("pages") or []:
                title = normal_space(page.get("title") or "").casefold()
                ext = normal_space(re.sub(r"={2,}[^=]*={2,}", " ", page.get("extract") or ""))
                if title and len(ext) > len(by_title.get(title, "")):
                    by_title[title] = ext
    for path in files_dir.glob("*/pages/*.json"):
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        title = normal_space(data.get("Subject") or "").casefold()
        ext = normal_space(re.sub(r"={2,}[^=]*={2,}", " ", data.get("About") or ""))
        if title and len(ext) > len(by_title.get(title, "")):
            by_title[title] = ext
    for path in files_dir.glob("*/*_raw.csv"):
        try:
            with path.open(encoding="utf-8-sig", newline="") as handle:
                for row in csv.DictReader(handle):
                    title = normal_space(row.get("Subject") or "").casefold()
                    ext = normal_space(re.sub(r"={2,}[^=]*={2,}", " ", row.get("About") or ""))
                    if title and len(ext) > len(by_title.get(title, "")):
                        by_title[title] = ext
        except (OSError, csv.Error):
            continue
    return by_title


def _extra_documents_from_tables(tables: dict[str, list[dict[str, Any]]], museums: dict[str, dict[str, Any]]) -> list[Document]:
    """Create retrieval Documents for cleaned hotels, restaurants, activities, and full wiki cache."""
    docs: list[Document] = []
    wiki_articles = _load_wiki_articles()
    for p in tables.get("person", []):
        pid = str(p.get("person_id", ""))
        pname = str(p.get("person_name") or "").strip()
        short = re.sub(r"\s*\([^)]*\)", "", pname).strip().casefold()
        full = wiki_articles.get(pname.casefold()) or wiki_articles.get(short)
        if pid and full:
            mids = [m for m in (p.get("museum_ids") or []) if m in museums] if isinstance(p.get("museum_ids"), list) else []
            for idx, chunk in enumerate(_chunk_words(full)):
                docs.append(Document(f"wiki_p:{pid}:{idx}", "wiki", pname, f"{pname}. {chunk}", source_urls(str(p.get("sources") or "")), museum_ids=mids))
    for a in tables.get("artifact", []):
        aid = str(a.get("artifact_id", ""))
        aname = str(a.get("artifact_name") or "").strip()
        full = wiki_articles.get(aname.casefold())
        if aid and full:
            mid = str(a.get("museum_id", ""))
            for idx, chunk in enumerate(_chunk_words(full)):
                docs.append(Document(f"wiki_a:{aid}:{idx}", "wiki", aname, f"{aname}. {chunk}", source_urls(str(a.get("sources") or "")), [aid], [mid] if mid in museums else []))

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


def _first_person_rewrite(name: str, role: str, about: str, *, add_intro: bool = True) -> str:
    """Convert third-person biography lead into natural first-person historical speech."""
    lead = re.split(r"(?<=[.!?])\s+(?=[A-Z])", normal_space(about), maxsplit=2)
    text = " ".join(lead[:2]).strip()
    short_name = name.split("(")[0].strip()
    irregular_verbs = "drove|fought|built|led|made|held|kept|sent|won|began|grew|became|had|took|gave|saw|knew|wrote|lost|found|came|went"
    patterns = [
        (rf"\b{re.escape(short_name)}(?:\s*\([^)]*\))?\s+(?:was|is)\b", "I was"),
        (rf"\b{re.escape(short_name)}(?:\s*\([^)]*\))?,\s+[^,]+,\s+(?:was|is)\b", "I was"),
        (rf"(?:^|(?<=[.!?]\s)){re.escape(short_name)}(?:\s*\([^)]*\))?\s+((?:[a-z]+ed|[a-z]+s|{irregular_verbs})\b)", r"I \1"),
        (r"\b(?:He|She)\s+was\b", "I was"),
        (r"\b(?:He|She)\s+is\b", "I am"),
        (r"\b(?:He|She)\s+ruled\b", "I ruled"),
        (r"\b(?:He|She)\s+built\b", "I built"),
        (r"\b(?:He|She)\s+founded\b", "I founded"),
        (r"\b(?:He|She)\s+became\b", "I became"),
        (r"\b(?:He|She)\s+had\b", "I had"),
        (rf"\b(?:He|She)\s+((?:[a-z]+ed|{irregular_verbs})\b)", r"I \1"),
    ]
    rewritten = text
    for pat, repl in patterns:
        rewritten = re.sub(pat, repl, rewritten, flags=re.I)
    rewritten = re.sub(r"(?:^|(?<=[.!?]\s))(?:his|her)\s+(?=[a-z])", "My ", rewritten, flags=re.I)
    rewritten = re.sub(r"\b(?:his|her)\s+(?=[a-z])", "my ", rewritten, flags=re.I)
    rewritten = re.sub(r"\b(?:himself|herself)\b", "myself", rewritten, flags=re.I)
    if add_intro and not rewritten.lower().startswith(("i am ", "i'm ")):
        intro = f"I am {short_name}" + (f", {role}" if role else "") + ". "
        rewritten = intro + rewritten
    return rewritten


class SmartMuseumAssistant:
    """Upgraded bilingual museum NLP assistant with security, personas, fuzzy matching, trained intent ML, and HF LLM support."""

    def __init__(
        self,
        knowledge: Knowledge,
        tables: dict[str, list[dict[str, Any]]],
        generator: Any | None = None,
        hf_guard: HFPromptGuard | None = None,
        nlp_model: TrainedMuseumNLP | None = None,
    ):
        self.knowledge = knowledge
        self.tables = tables
        self.generator = generator
        self.hf_guard = hf_guard
        self.nlp_model = nlp_model or get_trained_nlp()
        self._reply_cache: OrderedDict[tuple[str, str, str, str, str, str], Reply] = OrderedDict()
        self._cache_lock = Lock()
        self.llm_calls = 0
        self.extra_docs = _extra_documents_from_tables(tables, knowledge.museums)
        self.retriever = HybridRetriever(knowledge, self.extra_docs)

        self.artifacts = {str(r["artifact_id"]): r for r in tables.get("artifact", [])}
        self.museums = {str(r["museum_id"]): r for r in tables.get("museum", [])}
        self.people = {str(r["person_id"]): r for r in tables.get("person", [])}
        self.tickets = {str(r["museum_id"]): r for r in tables.get("museum_ticket", [])}

        # Map person_id -> list of (artifact_id, relationship_type)
        self.person_artifacts_map: dict[str, list[tuple[str, str]]] = {}
        for link in tables.get("person_artifact", []):
            pid, aid = str(link.get("person_id", "")), str(link.get("artifact_id", ""))
            if pid in self.people and aid in self.artifacts:
                self.person_artifacts_map.setdefault(pid, []).append((aid, str(link.get("relationship_type") or "associated")))
        for pid, p in self.people.items():
            short = re.sub(r"\s*\([^)]*\)", "", str(p.get("person_name") or "")).strip().casefold()
            if len(short) < 4:
                continue
            existing = {aid for aid, _ in self.person_artifacts_map.get(pid, [])}
            for aid, art in self.artifacts.items():
                if aid not in existing and re.search(rf"\b{re.escape(short)}\b", f"{art.get('artifact_name', '')} {art.get('creator', '')}", re.I):
                    self.person_artifacts_map.setdefault(pid, []).append((aid, "featured_in"))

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
        # Short Arabic names for sites ("الكرنك" for "مجمع معابد الكرنك"), kept only when they point to one site.
        short_ar: dict[str, set[str]] = {}
        for key, row in self.museums.items():
            title = str(row.get("museum_name") or "").strip()
            short = re.sub(r"^(?:مجمع\s+معابد|مجمع|معبد|معابد|متحف|منطقة|مقابر|جبانة)\s+", "", title)
            if short != title and len(short) >= 4:
                short_ar.setdefault(security_normalize(short), set()).add(key)
        for norm, keys in short_ar.items():
            if len(keys) == 1:
                key = next(iter(keys))
                self.aliases.append((norm, ("museum", key), str(self.museums[key].get("museum_name") or "")))
        self.aliases.sort(key=lambda item: (-len(item[0]), item[0]))
        self._entity_names: tuple[str, ...] = tuple(dict.fromkeys(row_title for _, _, row_title in self.aliases))

    @staticmethod
    def _has_museum_domain_signal(clean_q: str) -> bool:
        return bool(re.search(
            r"\b(?:museum|museums|pyramid|pyramids|pharaoh|pharaohs|egypt|egyptian|temple|temples|tomb|tombs|"
            r"artifact|artifacts|statue|statues|mummy|mummies|dynasty|hieroglyph|cairo|giza|luxor|aswan|"
            r"alexandria|karnak|hyksos|nile|hotel|hotels|restaurant|restaurants|ticket|tickets)\b|"
            r"(?:متحف|متاحف|هرم|اهرامات|فرعون|فراعنة|مصر|معبد|مقبرة|اثر|آثار|تمثال|مومياء|اسرة|القاهرة|الجيزة|الاقصر|اسوان|فندق|مطعم|تذكرة)",
            clean_q,
            re.I,
        ))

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

        # Normalize question words before the intent model, cache and retrieval share the query.
        question = re.sub(r"\b(who|what|where|when|how|why)['’]?s\b(?=\s+\w)",
                          lambda m: m[1] + " is", question, flags=re.IGNORECASE)

        # Strip optional "(Entity Name)" suffix when checking smalltalk/greetings/intents
        raw_clean_q = strip_parenthetical_entity(question)
        clean_q = security_normalize(raw_clean_q)
        cache_key = (
            clean_q,
            str(artifact_id or ""),
            str(museum_id or ""),
            str(person_id or ""),
            str(previous_artifact or ""),
            lang,
        )
        with self._cache_lock:
            cached = self._reply_cache.get(cache_key)
            if cached is not None:
                self._reply_cache.move_to_end(cache_key)
                return cached

        def _store(rep: Reply) -> Reply:
            with self._cache_lock:
                self._reply_cache[cache_key] = rep
                if len(self._reply_cache) > 512:
                    self._reply_cache.popitem(last=False)
            return rep

        intent_pred = self.nlp_model.predict_intent(raw_clean_q, entity_names=self._entity_names)

        if intent_pred.intent == "jailbreak" and intent_pred.confidence >= 0.80 and not self._has_museum_domain_signal(clean_q):
            return _store(Reply("blocked", MESSAGES[lang]["blocked"], lang, persona=persona, persona_name=persona_name, persona_gender=persona_gender))

        if _GREETING_RE.match(clean_q) or (intent_pred.intent == "greeting" and intent_pred.confidence >= 0.78 and not self._has_museum_domain_signal(clean_q)):
            return _store(self._greeting_reply(lang, persona, persona_name, persona_gender, person_id, artifact_id))

        if _HOW_ARE_YOU_RE.match(clean_q) or (intent_pred.intent == "how_are_you" and intent_pred.confidence >= 0.78):
            return _store(self._how_are_you_reply(lang, persona, persona_name, persona_gender, person_id, artifact_id, clean_q))

        if _JOKE_RE.search(clean_q) or (intent_pred.intent == "joke" and intent_pred.confidence >= 0.78):
            return _store(self._joke_reply(lang, persona, persona_name, persona_gender))

        if _THANKS_RE.match(clean_q):
            text = (
                "على الرحب والسعة! يسعدني دائماً إرشادك."
                if lang == "ar"
                else ("You are most welcome! Ask me more whenever you wish." if persona == "person" else "You're very welcome! Feel free to ask about any artifact, museum, restaurant, or hotel.")
            )
            return _store(Reply("greeting", text, lang, persona=persona, persona_name=persona_name, persona_gender=persona_gender, speech_text=prepare_speech_text(text, lang)))

        if _BYE_RE.match(clean_q):
            text = (
                "إلى اللقاء! أتمنى لك رحلة سعيدة بين كنوز مصر."
                if lang == "ar"
                else "Farewell for now! May your journey through Egypt's heritage be unforgettable."
            )
            return _store(Reply("greeting", text, lang, persona=persona, persona_name=persona_name, persona_gender=persona_gender, speech_text=prepare_speech_text(text, lang)))

        has_named_entity = self._find_entity_in_text(raw_clean_q) is not None
        if _OFF_TOPIC_DOMAINS_RE.search(clean_q) or (
            intent_pred.intent == "off_topic"
            and intent_pred.confidence >= 0.58
            and not self._has_museum_domain_signal(clean_q)
            and not has_named_entity
        ):
            return _store(self._off_topic_reply(lang, persona, persona_name, persona_gender, clean_q))

        # Local-first grounded engine handles routine, deterministic, & cached intents with zero API key usage.
        local_reply = self._grounded_answer(
            raw_clean_q, lang, artifact_id=artifact_id, museum_id=museum_id, person_id=person_id,
            previous_artifact=previous_artifact, persona=persona, persona_name=persona_name, persona_gender=persona_gender,
            intent_pred=intent_pred,
        )

        # Escalate to HF LLM only when explicitly forced (HF_ALWAYS_LLM=1) or when local retrieval lacks a direct answer.
        llm_ready = self.generator is not None and getattr(self.generator, "enabled", True)
        always_llm = os.getenv("HF_ALWAYS_LLM", "") == "1"
        topic_confirmed_absent = "records are brief and do not include" in local_reply.text or "السجلات المتاحة لي حالياً موجزة" in local_reply.text
        if llm_ready and (always_llm or (local_reply.status == "insufficient" and not topic_confirmed_absent)):
            hf_reply = self._try_llm(raw_clean_q, lang, artifact_id, museum_id, person_id, persona, persona_name, persona_gender)
            if hf_reply is not None:
                return _store(hf_reply)

        return _store(local_reply)

    def _greeting_reply(self, lang: str, persona: str, persona_name: str, persona_gender: str, person_id: str | None, artifact_id: str | None) -> Reply:
        if persona == "person" and person_id and person_id in self.people:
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

    def _how_are_you_reply(self, lang: str, persona: str, persona_name: str, persona_gender: str, person_id: str | None, artifact_id: str | None, clean_q: str) -> Reply:
        if persona == "person" and person_id and person_id in self.people:
            p = self.people[person_id]
            short_name = p["person_name"].split("(")[0].strip()
            role = (p.get("role") or "").lower()
            is_ancient = any(w in role for w in ("pharaoh", "king", "queen", "princess", "ruler", "prince", "vizier", "steward", "emperor", "official", "priest", "فرعون", "ملك", "ملكة", "أمير", "أميرة", "حاكم", "وزير", "كاهن", "كاهنة", "إمبراطور", "موظف")) or not role
            if "life" in clean_q:
                about = normal_space(p.get("about", ""))
                body = _first_person_rewrite(p["person_name"], p.get("role", ""), about)
                text = f"أنا {short_name}. {about}" if lang == "ar" else body
            elif is_ancient:
                if lang == "ar":
                    text = (
                        f"ميتة، شكراً لسؤالك! لكنني ما زلت متماسكة بعد كل هذه القرون. ماذا تود أن تعرف عن عصر {short_name}؟"
                        if persona_gender == "female"
                        else f"ميت، شكراً لسؤالك! لكنني ما زلت متماسكاً بعد كل هذه القرون. ماذا تود أن تعرف عن عصر {short_name}؟"
                    )
                else:
                    text = f"Dead, thanks for asking — though remarkably well-preserved for a few millennia! What would you like to know about my era?"
            else:
                text = (
                    f"أنا بخير في سجلات التاريخ، شكراً لسؤالك! اسألني عن اكتشافات {short_name}."
                    if lang == "ar"
                    else f"Doing quite well in the history books, thank you! Ask me about my expeditions and discoveries."
                )
        elif artifact_id and artifact_id in self.artifacts:
            aname = self.artifacts[artifact_id]["artifact_name"]
            text = (
                f"بأفضل حال، شكراً لسؤالك! بصفتي مرشدك المتحفي، يسعدني إخبارك بكل تفاصيل {aname}."
                if lang == "ar"
                else f"Doing wonderfully — dust-free, climate-controlled, and ready to tell you all about {aname}!"
            )
        else:
            text = (
                "بأفضل حال، شكراً لسؤالك! أنا مرشد أوجات المتحفي، كيف أساعدك اليوم؟"
                if lang == "ar"
                else "Doing great, thank you! Dust-free and ready to guide you through Egypt's museums, artifacts, dining, and stays."
            )
        return Reply("answer", text, lang, persona=persona, persona_name=persona_name, persona_gender=persona_gender, speech_text=prepare_speech_text(text, lang))

    def _joke_reply(self, lang: str, persona: str, persona_name: str, persona_gender: str) -> Reply:
        if persona == "person":
            text = (
                "بعد ثلاثة آلاف عام في الحجر الجيري والذهب، تعلمت أن الصبر فعلاً محفور في الصخر! والآن، عمّ تود أن تسأل؟"
                if lang == "ar"
                else "After three thousand years in limestone and gold, I've learned that patience really is set in stone! Now, what history shall we uncover?"
            )
        else:
            text = (
                "لماذا لا تأخذ المومياوات إجازة؟ لأنها تخشى أن تنفكّ وتسترخي أكثر من اللازم! اسألني عن أي متحف أو قطعة أثرية."
                if lang == "ar"
                else "Why don't Egyptian mummies take vacations? They're afraid they'll relax and unwind! Ask me about any museum, artifact, or pharaoh."
            )
        return Reply("answer", text, lang, persona=persona, persona_name=persona_name, persona_gender=persona_gender, speech_text=prepare_speech_text(text, lang))

    def _try_llm(self, question, lang, artifact_id, museum_id, person_id, persona, persona_name, persona_gender) -> Reply | None:
        try:
            hits = self.retriever.search(question, artifact_id=artifact_id, museum_id=museum_id, person_id=person_id, top_k=4)
            if not hits:
                hits = self.retriever.search(question, top_k=4)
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
            self.llm_calls += 1
            parsed = parse_json(self.generator.complete(ANSWER_PROMPT, json.dumps(payload, ensure_ascii=False), 450))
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

    def _place_summary_ar(self, doc: Document, domain: str) -> str:
        """One Arabic sentence about a hotel, restaurant or attraction, built from its record fields."""
        key = doc.id.split(":")[1] if ":" in doc.id else ""
        id_field = {"hotel": "hotel_id", "restaurant": "restaurant_id", "attraction": "attraction_id"}[domain]
        row = next((r for r in self.tables.get(domain, []) if str(r.get(id_field, "")) == key), None)
        if not row:
            return ""
        parts = []
        rating = row.get("overall_rating") or row.get("rating")
        if rating:
            reviews = row.get("reviews")
            parts.append(f"تقييمه {rating} من 5" + (f" ({reviews} مراجعة)" if reviews else ""))
        if domain == "hotel" and row.get("hotel_class"):
            parts.append(f"فئته {row['hotel_class']} نجوم")
        if domain == "hotel" and row.get("price_per_night"):
            parts.append(f"سعر الليلة نحو {row['price_per_night']} {row.get('currency') or 'EGP'}")
        if row.get("address") and domain == "restaurant":
            parts.append(f"وعنوانه {row['address']}")
        return f"{doc.title}: {'، '.join(parts)}." if parts else ""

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
        label_ar = {"hotel": "الفنادق", "restaurant": "المطاعم", "attraction": "الأنشطة والمعالم"}[domain]
        museum_note = f" near {self.museums[museum_id]['museum_name']}" if museum_id in self.museums else ""
        top_names = ", ".join(items)
        lead_doc = hits[0].document.text
        if lang == "ar":
            text = f"من أبرز {label_ar} القريبة المسجلة لدينا: {top_names}. {self._place_summary_ar(hits[0].document, domain)}".strip()
        else:
            text = f"Top recommended {label_en}{museum_note} include {top_names}. {lead_doc}"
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
        intent_pred: IntentPrediction | None = None,
    ) -> Reply:
        q_body = strip_parenthetical_entity(question)
        q_low = security_normalize(q_body)
        q_match = f"{q_low} {_ar_variants_text(q_low)}".strip()

        # Multi-domain intent detection: hotels, restaurants, attractions/activities
        if re.search(r"\b(?:hotels?|stay|accommodat|sleep|room|فندق|فنادق|اقام[ةه]|مبيت)\b", q_match) or (intent_pred and intent_pred.intent == "hotel" and intent_pred.confidence >= 0.68):
            return self._answer_place_domain(q_body, "hotel", museum_id, lang, persona, persona_name, persona_gender)
        if re.search(r"\b(?:restaurants?|eat|food|dining|lunch|dinner|cafe|مطعم|مطاعم|اكل|طعام)\b", q_match) or (intent_pred and intent_pred.intent == "restaurant" and intent_pred.confidence >= 0.68):
            return self._answer_place_domain(q_body, "restaurant", museum_id, lang, persona, persona_name, persona_gender)
        if re.search(r"\b(?:activit|attractions?|things\s+to\s+see|things\s+to\s+do|sightseeing|انشط[ةه]|نشاط|معالم|اماكن\s+قريب[ةه]|اماكن\s+سياحي[ةه]|مزارات)\b", q_match) or (intent_pred and intent_pred.intent == "attraction" and intent_pred.confidence >= 0.68):
            return self._answer_place_domain(q_body, "attraction", museum_id, lang, persona, persona_name, persona_gender)

        target = self._resolve_target(q_body, artifact_id, museum_id, person_id, previous_artifact)
        if not target:
            # Hybrid search fallback across museums/artifacts/people
            hits = self.retriever.search(q_body, top_k=3)
            if hits and hits[0].score >= 1.2:
                top_doc = hits[0].document
                parts = top_doc.id.split(":")
                if parts[0] in {"artifact", "person", "museum"}:
                    target = (parts[0], parts[1])

        if not target:
            # Check if it's a clearly non-museum factual question vs missing museum data
            if any(w in q_match for w in ("museum", "pyramid", "pharaoh", "egypt", "temple", "tomb", "artifact", "statue", "mummy", "متحف", "هرم", "فرعون", "معبد", "مومياء", "اثر")):
                return Reply("insufficient", MESSAGES[lang]["insufficient"], lang, persona=persona, persona_name=persona_name, persona_gender=persona_gender)
            return Reply("out_of_scope", MESSAGES[lang]["out_of_scope"], lang, persona=persona, persona_name=persona_name, persona_gender=persona_gender)

        kind, key = target
        citations: list[dict] = []
        docs = self.docs_by_key.get((kind, key), [])
        primary_doc = docs[0] if docs else None

        # Ticket query for a museum (or artifact's museum)
        if re.search(r"\b(?:tickets?|price|cost|admission|entry|fee|تذكرة|تذاكر|سعر|اسعار|دخول|بكم)\b", q_match) or (intent_pred and intent_pred.intent == "ticket" and intent_pred.confidence >= 0.68):
            mid = key if kind == "museum" else (self.artifacts.get(key, {}).get("museum_id") if kind == "artifact" else None)
            if mid and mid in self.tickets:
                t = self.tickets[mid]
                tdoc = (self.docs_by_key.get(("ticket", mid)) or [None])[0]
                self._cite(tdoc, f"last_checked: {t['last_checked']}", citations)
                mname = self.museums.get(mid, {}).get("museum_name", mid)
                if lang == "ar":
                    text = (
                        f"أسعار تذاكر {mname} (المسجلة بتاريخ {t['last_checked']}): "
                        f"للمصريين البالغين {t.get('egyptian_adult')} {t['currency']} (وللطالب {t.get('egyptian_student')} {t['currency']})، "
                        f"وللزائر الأجنبي البالغ {t.get('foreign_adult')} {t['currency']} (وللطالب {t.get('foreign_student')} {t['currency']})."
                    )
                else:
                    text = (
                        f"For {mname} (prices recorded on {t['last_checked']}), admission is "
                        f"{t['currency']} {t.get('egyptian_adult')} for Egyptian adults ({t.get('egyptian_student')} for students) "
                        f"and {t['currency']} {t.get('foreign_adult')} for foreign visitors ({t.get('foreign_student')} for students)."
                    )
                return Reply("answer", text, lang, citations, persona=persona, persona_name=persona_name, persona_gender=persona_gender, speech_text=prepare_speech_text(text, lang))

        if kind == "person":
            return self._answer_person(key, q_low, q_body, lang, docs, primary_doc, citations, intent_pred=intent_pred)

        if kind == "museum":
            m = self.museums[key]
            self._cite(primary_doc, f"address: {m['address']}", citations)
            if re.search(r"\b(?:where|address|located|city|map|اين|عنوان|موقع|مدينة)\b", q_low):
                text = (
                    f"يقع {m['museum_name']} في {m.get('governorate') or m.get('city')}، وعنوانه: {m['address']}."
                    if lang == "ar"
                    else f"{m['museum_name']} is in {m.get('city')}, {m.get('governorate')}, located at {m['address']}."
                )
            else:
                text = (
                    f"يقع {m['museum_name']} في {m.get('governorate') or m.get('city')} عند {m['address']}، ويضم {m.get('artifact_count', 0)} قطعة أثرية و{m.get('person_count', 0)} شخصية تاريخية مسجلة."
                    if lang == "ar"
                    else f"{m['museum_name']} stands in {m.get('city')}, {m.get('governorate')} ({m['address']}). Our catalog records {m.get('artifact_count', 0)} artifacts and {m.get('person_count', 0)} historical figures associated with it."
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
                    f"القطعة الأثرية «{a['artifact_name']}» مصنوعة من {a['material']}."
                    if lang == "ar"
                    else f"{a['artifact_name']} is crafted from {a['material']}."
                )
                return Reply("answer", text, lang, citations, persona="guide", persona_name="Udjat Museum Guide", persona_gender="neutral", speech_text=prepare_speech_text(text, lang))

        if re.search(r"\b(?:who\s+(?:made|created|built|carved|crafted)|creator|builder|architect|من\s+(?:صنع|بنى))\b", q_low):
            if a.get("creator"):
                self._cite(primary_doc, f"creator: {a['creator']}", citations)
                text = (
                    f"تُنسَب قطعة «{a['artifact_name']}» في السجلات إلى {a['creator']}."
                    if lang == "ar"
                    else f"Our records attribute {a['artifact_name']} to {a['creator']}."
                )
                return Reply("answer", text, lang, citations, persona="guide", persona_name="Udjat Museum Guide", persona_gender="neutral", speech_text=prepare_speech_text(text, lang))
            # Creator unrecorded: explain clearly instead of failing silently!
            extras = [x for x in (
                (f"تعود إلى {a['creation_date_text']}" if lang == "ar" else f"dated to {a['creation_date_text']}") if a.get("creation_date_text") else "",
                (f"مصنوعة من {a['material']}" if lang == "ar" else f"made of {a['material']}") if a.get("material") else "",
                (f"عُثر عليها في {a['findspot']}" if lang == "ar" else f"discovered at {a['findspot']}") if a.get("findspot") else "",
            ) if x]
            text = (
                f"اسم الصانع الفردي لـ «{a['artifact_name']}» غير مسجل في الكتالوج، لكن السجلات تذكر أنها {'، '.join(extras) or about}."
                if lang == "ar"
                else f"The individual maker of {a['artifact_name']} isn't recorded in our archives, though we do know it is {', '.join(extras)}."
            )
            return Reply("answer", text, lang, citations, persona="guide", persona_name="Udjat Museum Guide", persona_gender="neutral", speech_text=prepare_speech_text(text, lang))

        if re.search(r"\b(?:where|findspot|found|original|located|displayed|museum|اين|عثر|الاصل|يعرض|متحف)\b", q_low):
            found_orig = re.search(r"\boriginal now in ([^)]+)\)", a.get("findspot", ""), re.I)
            if a.get("findspot") or mname:
                if a.get("findspot"):
                    self._cite(primary_doc, f"findspot: {a['findspot']}", citations)
                if lang == "ar":
                    clauses = []
                    if a.get("findspot"):
                        clauses.append(f"عُثر على «{a['artifact_name']}» في: {a['findspot']}")
                    if mname:
                        clauses.append(f"وهي مدرجة ضمن مقتنيات {mname}")
                    if found_orig:
                        clauses.append(f"بينما توجد النسخة الأصلية حالياً في {found_orig.group(1)}")
                    text = "، ".join(clauses) + "."
                else:
                    clauses = []
                    if a.get("findspot"):
                        clauses.append(f"{a['artifact_name']} was uncovered at {a['findspot']}")
                    else:
                        clauses.append(f"{a['artifact_name']} is featured in our collection")
                    if mname:
                        clauses.append(f"and is cataloged under {mname}")
                    if found_orig:
                        clauses.append(f"with the original piece currently held in {found_orig.group(1)}")
                    text = " ".join(clauses) + "."
                return Reply("answer", text, lang, citations, persona="guide", persona_name="Udjat Museum Guide", persona_gender="neutral", speech_text=prepare_speech_text(text, lang))

        if re.search(r"\b(?:when|date|dynasty|built|made|created|age|period|متى|تاريخ|اسرة|عصر)\b", q_low):
            bits = [x for x in (a.get("creation_date_text"), a.get("dynasty")) if x]
            if bits:
                text = (
                    f"يعود تاريخ «{a['artifact_name']}» وفق السجلات إلى {' — '.join(bits)}."
                    if lang == "ar"
                    else f"{a['artifact_name']} dates back to {', '.join(bits)}."
                )
                return Reply("answer", text, lang, citations, persona="guide", persona_name="Udjat Museum Guide", persona_gender="neutral", speech_text=prepare_speech_text(text, lang))

        # Sentence-level Wikipedia & catalog search for specific questions about an artifact
        wiki_docs = self.docs_by_key.get(("wiki_a", key), [])
        best_sents: list[tuple[float, str, Document]] = []
        for doc in [d for d in ([primary_doc] + wiki_docs) if d]:
            prose = about if doc is primary_doc else doc.text
            if doc.kind == "wiki" and prose.startswith(f"{a['artifact_name']}. "):
                prose = prose[len(a["artifact_name"]) + 2:].strip()
            for sent in re.split(r"(?<=[.!?])\s+(?=[A-Z])", prose):
                s_clean = normal_space(sent)
                if len(s_clean) < 25 or not s_clean[0].isupper() or not s_clean.endswith((".", "!", "?")):
                    continue
                rel = self.nlp_model.sentence_relevance(question, s_clean, entity_name=a["artifact_name"])
                if rel["is_grounded"]:
                    best_sents.append((float(rel["score"]), s_clean, doc))
        if best_sents:
            best_sents.sort(key=lambda item: (-item[0], len(item[1])))
            chosen = []
            for _, s_clean, doc in best_sents[:2]:
                if s_clean not in chosen:
                    chosen.append(s_clean)
                    self._cite(doc, s_clean[:240], citations)
            snippet = " ".join(chosen)
            text = (
                f"حول «{a['artifact_name']}»: {snippet}"
                if lang == "ar"
                else snippet
            )
            return Reply("answer", text, lang, citations, persona="guide", persona_name="Udjat Museum Guide", persona_gender="neutral", speech_text=prepare_speech_text(text, lang))

        # Natural Museum Guide summary
        lead = re.split(r"(?<=[.!?])\s+(?=[A-Z])", about, maxsplit=2)
        summary = " ".join(lead[:2]).strip()
        if lang == "ar":
            text = f"«{a['artifact_name']}»" + (f" (بـ {mname})" if mname else "") + f": {summary}"
        else:
            text = (f"{summary} You can explore it in the {mname} collection." if mname and mname.lower() not in summary.lower() else summary) or f"{a['artifact_name']} at {mname}."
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

    def _off_topic_reply(self, lang: str, persona: str, persona_name: str, persona_gender: str, clean_q: str) -> Reply:
        if persona == "person":
            if any(w in clean_q for w in ("cake", "bake", "recipe", "cook", "spaghetti", "pizza", "كيك", "وصفة", "طبخ", "مكرونة")):
                text = (
                    "حكمتُ مصر القديمة ولم أخبز كعكة منذ أكثر من ثلاثة آلاف عام! اسألني عن عصري أو آثار مصر بدلاً من ذلك."
                    if lang == "ar"
                    else f"I'm {persona_name} — I haven't baked a cake or followed a modern recipe in over three millennia! Ask me about my era, monuments, or the museum collection instead."
                )
            else:
                text = (
                    "هذا خارج نطاق سجلات التاريخ المصري القديم. اسألني عن حياتي أو المتاحف والآثار!"
                    if lang == "ar"
                    else f"That falls well outside ancient Egypt's archives! Ask me about my reign, the museums, or the artifacts instead."
                )
        else:
            text = (
                "أنا مرشد متحفي مصري، ولستُ طاهياً أو محرك بحث عام! للموضوعات غير المتعلقة بالمتاحف يُرجى مراجعة موقع متخصص، أو اسألني عن المتاحف والآثار والمطاعم القريبة."
                if lang == "ar"
                else "I'm an Egyptian museum guide, not a pastry chef or general search engine! For unrelated topics like recipes or coding, please check a specialized site — or ask me about Egypt's museums, artifacts, restaurants, or hotels."
            )
        return Reply("out_of_scope", text, lang, persona=persona, persona_name=persona_name, persona_gender=persona_gender)

    def _answer_person(
        self,
        key: str,
        q_low: str,
        question: str,
        lang: str,
        docs: list[Document],
        primary_doc: Document | None,
        citations: list[dict],
        *,
        intent_pred: IntentPrediction | None = None,
    ) -> Reply:
        p = self.people[key]
        persona, persona_name, persona_gender = "person", p["person_name"], str(p.get("persona_gender") or "neutral")
        short_name = p["person_name"].split("(")[0].strip()
        about = normal_space(p.get("about", ""))
        wiki_docs = self.docs_by_key.get(("wiki_p", key), [])
        all_person_docs = [d for d in (docs + wiki_docs) if d]

        q_match = f"{q_low} {_ar_variants_text(q_low)}".strip()

        correction = self._check_person_misconception(q_low, p, lang)
        if correction:
            self._cite(primary_doc, about[:200] if about else (primary_doc.text[:200] if primary_doc else ""), citations)
            return Reply("answer", correction, lang, citations, persona=persona, persona_name=persona_name, persona_gender=persona_gender, speech_text=prepare_speech_text(correction, lang))

        # 1. Linked artifacts / treasures / monuments question
        if any(re.search(rf"\b{re.escape(w)}\b", q_match) for w in _TOPIC_KEYWORDS["artifact"]) or (
            intent_pred is not None and intent_pred.intent == "person_artifact" and intent_pred.confidence >= 0.55
        ):
            linked = self.person_artifacts_map.get(key, [])
            if linked:
                names = []
                for aid, rel in linked[:5]:
                    art = self.artifacts[aid]
                    mname = self.museums.get(str(art.get("museum_id", "")), {}).get("museum_name", "")
                    names.append(f"{art['artifact_name']}" + (f" ({mname})" if mname else ""))
                    adoc = (self.docs_by_key.get(("artifact", aid)) or [primary_doc])[0]
                    self._cite(adoc, art.get("about") or art["artifact_name"], citations)
                text = (
                    f"القطع الأثرية المرتبطة بي في المجموعة تشمل: {'، '.join(names)}."
                    if lang == "ar"
                    else f"Treasures connected to me in the collection include {', '.join(names)}."
                )
                return Reply("answer", text, lang, citations, persona=persona, persona_name=persona_name, persona_gender=persona_gender, speech_text=prepare_speech_text(text, lang))
            mids = p.get("museum_ids") or []
            if isinstance(mids, str):
                mids = re.findall(r"[\w]+", mids)
            mnames = [self.museums[m]["museum_name"] for m in mids if m in self.museums]
            self._cite(primary_doc, about[:180] if about else (primary_doc.text[:180] if primary_doc else ""), citations)
            text = (
                f"لا توجد قطع أثرية مسجلة باسمي مباشرة في جدول الروابط، لكن اسمي مرتبط في الكتالوج بـ: {'، '.join(mnames) or 'المتاحف المصرية'}."
                if lang == "ar"
                else f"No individual artifacts are linked directly under my record yet, though my catalog entries appear under {', '.join(mnames) or 'the museum collection'}."
            )
            return Reply("insufficient" if not mnames else "answer", text, lang, citations, persona=persona, persona_name=persona_name, persona_gender=persona_gender, speech_text=prepare_speech_text(text, lang))

        # 2. Dates / reign / birth / death / dynasty
        if re.search(r"\b(?:when|born|birth|died|death|reign|dynasty|متى|ولد|ولدت|وفاة|توفيت|حكم|حكمت|اسرة)\b", q_match) or (
            intent_pred is not None and intent_pred.intent == "person_reign" and intent_pred.confidence >= 0.55
        ):
            if p.get("dynasty") or p.get("reign_text") or p.get("birth_text") or p.get("death_text"):
                self._cite(primary_doc, f"dynasty: {p['dynasty']}" if p.get("dynasty") else about[:180], citations)
                if lang == "ar":
                    clauses = []
                    if p.get("dynasty"):
                        clauses.append(f"أنتمي إلى {p['dynasty']}")
                    if p.get("reign_text"):
                        clauses.append(f"وقد امتدت فترة حكمي في {p['reign_text']}")
                    if p.get("birth_text"):
                        clauses.append(f"وُلدتُ في {p['birth_text']}")
                    if p.get("death_text"):
                        clauses.append(f"وتوفيتُ في {p['death_text']}")
                    text = "، ".join(clauses) + "."
                else:
                    clauses = []
                    if p.get("dynasty"):
                        clauses.append(f"I belonged to the {p['dynasty']}")
                    if p.get("reign_text"):
                        clauses.append(f"reigning around {p['reign_text']}" if clauses else f"I reigned around {p['reign_text']}")
                    if p.get("birth_text"):
                        clauses.append(f"was born {p['birth_text']}" if clauses else f"I was born {p['birth_text']}")
                    if p.get("death_text"):
                        clauses.append(f"and passed away {p['death_text']}" if clauses else f"I passed away {p['death_text']}")
                    text = ", ".join(clauses) + "."
                return Reply("answer", text, lang, citations, persona=persona, persona_name=persona_name, persona_gender=persona_gender, speech_text=prepare_speech_text(text, lang))
            self._cite(primary_doc, about[:180] if about else (primary_doc.text[:180] if primary_doc else ""), citations)
            text = (
                f"السجلات المتاحة لـ {short_name} لا تحدد تواريخ دقيقة للميلاد أو الوفاة أو فترة الحكم — لكن يمكنك سؤالي عن أعمالي أو الآثار المرتبطة بي!"
                if lang == "ar"
                else f"My surviving historical records don't pin down my exact birth, death, or reign dates — feel free to ask about my life or artifacts instead."
            )
            return Reply("insufficient", text, lang, citations, persona=persona, persona_name=persona_name, persona_gender=persona_gender, speech_text=prepare_speech_text(text, lang))

        # 3. Topic-specific & entity-stripped grounded sentence retrieval (never hallucinate bio on unanswerable queries)
        matched_topic = next(
            (topic for topic in ("family", "battle", "tomb", "monument")
             if any(re.search(rf"\b{re.escape(w)}\b", q_match) for w in _TOPIC_KEYWORDS[topic])),
            None,
        )
        if not matched_topic and intent_pred is not None and intent_pred.confidence >= 0.62:
            matched_topic = {
                "person_family": "family",
                "person_battle": "battle",
                "person_tomb": "tomb",
            }.get(intent_pred.intent)

        is_identity_question = bool(
            re.search(
                r"\b(?:who\s+are\s+you|who\s+were\s+you|who\s+(?:is|was)\b|tell\s+me\s+about\s+yourself|about\s+you|summary|summarize|"
                r"your\s+life|life\s+story|introduce\s+yourself|famous\s+for|known\s+for|what\s+did\s+you\s+(?:do|achieve)|"
                r"من\s+(?:هو|هي|كان|كانت)|مين\s+(?:هو|هي)|نبذ[ةه]\s+عن|عرفني\s+(?:ب|على)|من\s+انت|من\s+انتي|من\s+تكون|مين\s+انت|مين\s+انتي|انت\s+مين|انتي\s+مين|عرفني\s+بنفسك|"
                r"احكي\s+لي\s+عن\s+نفسك|احكيلي\s+عن\s+نفسك|احكيلي\s+عن\s+حياتك|قولي\s+عن\s+حياتك|قوليلي\s+عن\s+(?:نفسك|حياتك)|نبذة\s+عن\s+حياتك|بماذا\s+اشتهرت)\b",
                q_low,
            )
        ) or (intent_pred is not None and intent_pred.intent == "person_identity" and intent_pred.confidence >= 0.48 and not matched_topic)

        if matched_topic or not is_identity_question:
            best_sents: list[tuple[float, str, Document]] = []
            topic_kws = _TOPIC_KEYWORDS.get(matched_topic, ()) if matched_topic else ()
            for doc in all_person_docs:
                prose = doc.text
                if doc.kind == "person":
                    m_about = re.search(r"\babout:\s*(.+?)(?:\s+updated_at:.*)?$", prose)
                    prose = m_about.group(1) if m_about else ""
                elif doc.kind == "wiki" and prose.startswith(f"{p['person_name']}. "):
                    prose = prose[len(p["person_name"]) + 2:].strip()
                for sent in re.split(r"(?<=[.!?؟])\s+(?=[A-Z\u0600-\u06ff])", prose):
                    s_clean = re.sub(r"^(?:Biography|Early life|Reign|Life|Overview|Death and burial)\s+", "", normal_space(sent))
                    if len(s_clean) < 25 or not (s_clean[0].isupper() or not s_clean[0].isascii()) or not s_clean.endswith((".", "!", "?", "؟")):
                        continue
                    rel = self.nlp_model.sentence_relevance(
                        question,
                        s_clean,
                        entity_name=p["person_name"],
                        topic_keywords=topic_kws,
                    )
                    if matched_topic:
                        if rel["topic_hits"]:
                            best_sents.append((float(rel["score"]), s_clean, doc))
                    elif rel["is_grounded"]:
                        best_sents.append((float(rel["score"]), s_clean, doc))

            if best_sents:
                best_sents.sort(key=lambda item: (-item[0], len(item[1])))
                picked = []
                seen_s = set()
                for _, s_clean, doc in best_sents[:2]:
                    if s_clean not in seen_s:
                        seen_s.add(s_clean)
                        self._cite(doc, s_clean[:240], citations)
                        picked.append(_first_person_rewrite(p["person_name"], "", s_clean, add_intro=False))
                text = " ".join(picked)
                if lang == "ar":
                    text = f"بحسب السجلات المتاحة عن {short_name}: " + " ".join(s for _, s, _ in best_sents[:2])
                return Reply("answer", text, lang, citations, persona=persona, persona_name=persona_name, persona_gender=persona_gender, speech_text=prepare_speech_text(text, lang))

            # Honest in-character abstention when the catalog/wiki records do not cover the asked topic/fact
            self._cite(primary_doc, about[:180] if about else (primary_doc.text[:180] if primary_doc else ""), citations)
            topic_desc_en = {
                "battle": "battles or military campaigns",
                "family": "my family tree or famous relatives",
                "tomb": "my tomb or burial details",
                "monument": "temples or monuments built under my reign",
            }
            topic_desc_ar = {
                "battle": "المعارك أو الحملات العسكرية",
                "family": "شجرة العائلة أو الأقارب المشهورين",
                "tomb": "المقبرة أو تفاصيل الدفن",
                "monument": "المعابد أو الآثار التي شيدتها",
            }
            if matched_topic:
                text = (
                    f"السجلات المتاحة لي حالياً موجزة ولا تتضمن تفاصيل عن {topic_desc_ar[matched_topic]}، لكن يمكنك سؤالي عن سيرتي أو القطع الأثرية المرتبطة بي."
                    if lang == "ar"
                    else f"My current catalog records are brief and do not include details about {topic_desc_en[matched_topic]}, so I cannot confirm that — though you can ask about my reign or the treasures linked to me."
                )
            else:
                text = (
                    f"السجلات التاريخية المتاحة عن {short_name} لا تحتوي على تفاصيل كافية للإجابة عن هذا السؤال — اسألني عن عصري أو الآثار المرتبطة بي!"
                    if lang == "ar"
                    else f"My surviving historical records for {short_name} don't cover that specific detail — feel free to ask about my life, reign, or the artifacts connected to me!"
                )
            return Reply("insufficient", text, lang, citations, persona=persona, persona_name=persona_name, persona_gender=persona_gender, speech_text=prepare_speech_text(text, lang))

        # 4. General identity / life summary
        self._cite(primary_doc, about[:220] if about else (primary_doc.text[:220] if primary_doc else ""), citations)
        dynasty_note = f" from the {p['dynasty']}" if p.get("dynasty") and p["dynasty"].lower() not in about.lower() else ""
        if lang == "ar":
            role_ar = f" — {p['role']}" if p.get("role") else ""
            text = f"أنا {short_name}{role_ar}. {about}"
        else:
            text = _first_person_rewrite(p["person_name"], p.get("role", ""), about)
            if dynasty_note and len(text.split()) < 28:
                text = text.rstrip(".") + f",{dynasty_note}."
        return Reply("answer", text, lang, citations, persona=persona, persona_name=persona_name, persona_gender=persona_gender, speech_text=prepare_speech_text(text, lang))

    def _check_person_misconception(self, q_low: str, p: dict[str, Any], lang: str) -> str | None:
        combined = " ".join(str(p.get(k) or "") for k in ("person_name", "role", "dynasty", "about")).lower()
        if any(w in q_low for w in ("roman emperor", "greek", "french", "british")) and not any(w in combined for w in ("roman", "greek", "ptolemaic", "french", "british")):
            if lang == "ar":
                return f"أنا {p['person_name']}. هذا الوصف غير دقيق؛ تذكر السجلات أنني {p.get('role') or 'من حكام مصر'} ({p.get('dynasty') or ''})."
            return f"I am {p['person_name']}. That description is mistaken — the historical records identify me as {p.get('role') or 'a figure of Egypt'}" + (f" ({p['dynasty']})" if p.get("dynasty") else "") + "."
        return None
