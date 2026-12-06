"""Arabic copies of the catalog records, so Arabic questions get answers written from Arabic text.

The Gold table gold_translation_ar.csv holds a reviewed Arabic version of each museum, artifact and person
field (names, roles, dates, materials, descriptions...). The assistant builds a second knowledge base from
these Arabic records: Arabic questions can then name an artifact or a person in Arabic, and the answer and the
voice are Arabic from the start instead of English sentences with a few names swapped.
"""

from __future__ import annotations

import csv
import logging
from pathlib import Path

LOG = logging.getLogger("udjat.arabic")

# Which Gold table each translated entity lives in, and the column that holds its ID.
ENTITY_TABLES = {"artifact": "artifact_id", "person": "person_id", "museum": "museum_id"}


def load_translations(path: str | Path) -> dict[tuple[str, str, str], str]:
    """Read (entity, entity_id, field) -> Arabic text. Missing file -> empty mapping."""
    out: dict[tuple[str, str, str], str] = {}
    try:
        with Path(path).open(encoding="utf-8-sig", newline="") as handle:
            for row in csv.DictReader(handle):
                ar = (row.get("text_ar") or "").strip()
                if ar:
                    out[(row["entity"].strip(), str(row["entity_id"]).strip(), row["field"].strip())] = ar
    except (OSError, KeyError) as exc:
        LOG.warning("Arabic translations unavailable: %s", exc)
    return out


def arabic_tables(tables: dict[str, list[dict]], translations: dict[tuple[str, str, str], str]) -> dict[str, list[dict]]:
    """Return a copy of the assistant tables with every translated field replaced by its Arabic text.

    IDs, links, URLs, prices and anything without a translation stay as they are, so the Arabic and English
    knowledge bases point at exactly the same records.
    """
    if not translations:
        return tables
    copy = dict(tables)
    for entity, id_field in ENTITY_TABLES.items():
        rows = tables.get(entity) or []
        new_rows = []
        for row in rows:
            key = str(row.get(id_field, "")).strip()
            updated = dict(row)
            for field in row:
                ar = translations.get((entity, key, field))
                if ar:
                    updated[field] = ar
            new_rows.append(updated)
        copy[entity] = new_rows
    return copy
