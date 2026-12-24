# Copyright (c) 2026 Udjat contributors. All rights reserved.
"""Strict, extractive answers for the lightweight demo."""
from dataclasses import dataclass
import re

from .museum_chat import MESSAGES, Knowledge, Reply, language_of, normal_space, policy_text, question_policy, contains_profanity


ALIASES = {
    "Dendera Zodiac": ("دائرة البروج في دندرة", "زودياك دندرة"),
    "Great Pyramid of Khufu": ("الهرم الأكبر", "هرم خوفو", "great pyramid", "pyramid of khufu"),
    "Tutankhamun's meteoric iron dagger": ("خنجر توت عنخ آمون", "tutankhamun's dagger", "king tut's dagger"),
    "Coptic Museum": ("المتحف القبطي",),
}
SUMMARY = r"(?:what (?:is|was|are) (?:the )?@|tell me about (?:the )?@|who (?:is|was) @|احكي لي عن @|ما هي @|ما هو @|ما @|من هو @)"
FINDSPOT = r"(?:where (?:was|were) (?:the )?@ found|اين عثر علي @)"
MATERIAL = r"(?:what (?:is|was|were) (?:the )?@ made (?:of|from)|what material (?:is|was) (?:the )?@ made (?:of|from)|مم صنع @|مما صنع @|مم صنع نصل @)"
CREATOR = r"(?:who (?:made|created|built|carved) (?:the )?@|من (?:صنع|بني) @)"
DATE = r"(?:when (?:was|were) (?:the )?@ (?:built|made|created)|متي (?:صنع|بني) @)"
CURRENT = r"(?:where is (?:the )?original @(?: now| today)?|where is (?:the )?original(?: now| today)?)"
LOCATION = r"(?:where is (?:the )?@(?: located)?|اين يقع @|اين @)"
FOLLOWUPS = {
    "what are you made of": "what is @ made of",
    "what is it made of": "what is @ made of",
    "who made you": "who made @",
    "where were you found": "where was @ found",
    "what are you": "what is @",
    "and when were you made": "when was @ made",
    "where is it": "where is @",
    "where is the original now": "where is the original @ now",
}


def query_text(text):
    text = re.sub(r"\b(what|where|who)[’']s\b", r"\1 is", policy_text(text))
    return normal_space(re.sub(r"[^\w@]+", " ", text))


@dataclass
class Record:
    title: str
    fields: dict
    documents: list


class RecordChat:
    """Retrieve a named record and return evidence for a supported question."""

    def __init__(self, knowledge: Knowledge, tables):
        docs = {}
        for document in knowledge.documents:
            kind, key, _ = document.id.split(":", 2)
            docs.setdefault((kind, key), []).append(document)
        self.records = {}
        aliases = []
        for kind in ("artifact", "person", "museum"):
            for row in tables[kind]:
                key, title = row[f"{kind}_id"], row[f"{kind}_name"]
                record = Record(title, row, docs.get((kind, key), []))
                self.records[kind, key] = record
                titles = (title, *ALIASES.get(title, ()))
                aliases.extend((query_text(name), (kind, key)) for name in titles)
        self.aliases = sorted(set(aliases), key=lambda item: (-len(item[0]), item[0], item[1]))

    def ask(self, question, artifact_id=None, language="auto", museum_id=None, previous_artifact=None):
        lang = language_of(question, language)
        stop = question_policy(question)
        if stop:
            return Reply(stop, MESSAGES[lang][stop], lang)
        query = query_text(question)
        if query in {"hello", "hi", "hey", "مرحبا", "اهلا", "السلام عليكم"}:
            return Reply("greeting", MESSAGES[lang]["greeting"], lang)
        target, intent = self._match(query, artifact_id, museum_id, previous_artifact)
        if not target:
            status = "insufficient" if artifact_id or museum_id or "@" in intent else "out_of_scope"
            return Reply(status, MESSAGES[lang][status], lang)
        record = self.records[target]
        facts = self._facts(record, intent, target[0])
        text = " ".join(fact for fact, _ in facts)
        if not text or contains_profanity(text):
            return Reply("insufficient", MESSAGES[lang]["insufficient"], lang)
        citations = [{"doc_id": doc.id, "title": doc.title, "sources": doc.sources, "quote": quote}
                     for _, (doc, quote) in facts]
        # The Udjat source descriptions are English. The model-backed mode translates them.
        return Reply("answer", text, "en", citations)

    def _match(self, query, artifact_id, museum_id, previous_artifact):
        chosen = ("artifact", artifact_id) if artifact_id else (("museum", museum_id) if museum_id else None)
        matches = [(name, key) for name, key in self.aliases if f" {name} " in f" {query} "]
        if matches:
            name, target = matches[0]
            intent = re.sub(rf"(?<!\w){re.escape(name)}(?!\w)", "@", query, count=1)
            if chosen and target != chosen:
                return None, intent
            # Preserve any other words, so a name mentioned in an unsupported premise is insufficient.
            return target, intent
        if query in FOLLOWUPS and (chosen or previous_artifact):
            return chosen or ("artifact", previous_artifact), FOLLOWUPS[query]
        return None, query

    def _facts(self, record, intent, kind):
        intro, separator, followup = intent.partition(" and ")
        if separator and not (re.fullmatch(SUMMARY, intro) and re.fullmatch(CURRENT, followup)):
            return []
        facts = []

        def cite(quote, answer):
            quote = normal_space(quote)
            if not quote or contains_profanity(quote):
                return
            for doc in record.documents:
                if not contains_profanity(doc.title) and quote in doc.text:
                    facts.append((answer, (doc, quote)))
                    break

        row = record.fields
        if re.fullmatch(SUMMARY, intro):
            about = normal_space(row.get("about", ""))
            sentence = re.split(r"(?<=[.!?]) (?=[A-Z])", about, maxsplit=1)[0]
            if sentence and len(sentence) <= 450:
                if sentence.endswith((".", "!", "?")):
                    cite(sentence, sentence)
                else:
                    cite(sentence, sentence + ".")
            elif row.get("artifact_type"):
                cite("artifact_type: " + row["artifact_type"], f"{record.title} is recorded as {row['artifact_type']}.")
        elif kind == "artifact":
            for pattern, field, wording in (
                (FINDSPOT, "findspot", "Recorded findspot"), (MATERIAL, "material", "Recorded material"),
                (CREATOR, "creator", "Recorded creator"), (DATE, "creation_date_text", "Recorded date"),
            ):
                value = row.get(field)
                if value and value.casefold() not in {"unknown", "not recorded", "n/a"} and re.fullmatch(pattern, intro):
                    cite(f"{field}: {value}", f"{wording}: {value.rstrip('.')}.")
        elif kind == "museum" and re.fullmatch(LOCATION, intro) and row.get("address"):
            cite(f"address: {row['address']}", f"Recorded address: {row['address'].rstrip('.')}.")
        if re.fullmatch(CURRENT, followup or intro):
            found = re.search(r"\boriginal now in ([^)]+)\)", row.get("findspot", ""), re.I)
            if found:
                cite(found[0], f"The record lists the original in {found[1]}.")
        return facts
