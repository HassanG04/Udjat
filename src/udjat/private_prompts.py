# Copyright (c) 2026 Udjat contributors. All rights reserved.
"""Read optional model instructions from an operator-owned file outside release inputs."""

from functools import lru_cache
import json
import os
from pathlib import Path


@lru_cache(maxsize=1)
def _templates():
    default = Path(__file__).resolve().parents[2] / ".private" / "prompts.json"
    path = Path(os.getenv("UDJAT_PROMPTS_FILE") or default)
    if not path.is_file():
        return {}
    return json.loads(path.read_text(encoding="utf-8"))


def instruction(name, *, optional=False, **values):
    text = _templates().get(name)
    if not text:
        if optional:
            return ""
        raise RuntimeError(f"Configure the private Udjat instruction file for {name}.")
    return text.format(**values) if values else text
