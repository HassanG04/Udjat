# Copyright (c) 2026 Udjat contributors. All rights reserved.
"""Project paths independent of the notebook's working directory."""
import os
import re
from pathlib import Path

ROOT = Path(os.environ.get('UDJAT_ROOT', Path(__file__).resolve().parents[2]))
DATA = ROOT / 'Data'
FILES = DATA / 'files'
NOTEBOOKS = DATA / 'notebooks'


def slug(name: str) -> str:
    value = re.sub(r'[^a-z0-9]+', '_', name.lower()).strip('_')
    if not value:
        raise ValueError('Museum name must contain letters or numbers')
    return value


def museum_dir(museum: str) -> Path:
    path = FILES / slug(museum)
    path.mkdir(parents=True, exist_ok=True)
    return path


def csv_path(museum: str, kind: str) -> Path:
    if kind not in {'raw', 'facts', 'parameters'}:
        raise ValueError(kind)
    return museum_dir(museum) / f'{slug(museum)}_{kind}.csv'
