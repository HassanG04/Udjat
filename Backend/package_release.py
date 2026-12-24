# Copyright (c) 2026 Udjat contributors. All rights reserved.
"""Package the Museum API for Azure App Service ZIP deployment."""

import argparse
from io import BytesIO
import tokenize
from hashlib import sha256
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]


def release_files():
    files = {"requirements.txt": ROOT / "Backend/requirements.txt"}
    for folder, names in (
        ("Backend", "app.py catalog.py trip_planner.py accounts.py account_store.py protection.py interests.py"),
        ("src/udjat", "__init__.py paths.py data_optimization.py private_prompts.py"),
        ("src/udjat/assistant", "__init__.py enhanced_nlp.py museum_chat.py nlp_trainer.py security.py tts.py"),
        ("src/udjat/assistant/data", "udjat_gold_export.csv"),
    ):
        for name in names.split():
            key = f"{folder}/{name}"
            files[key] = ROOT / key
    for folder, tables in (
        ("Data/Gold", "artifact attraction hotel museum museum_attraction museum_hotel museum_restaurant museum_ticket person person_artifact restaurant"),
        ("Data/Hotels", "hotel museum_hotel"),
    ):
        for table in tables.split():
            key = f"{folder}/gold_{table}.csv"
            files[key] = ROOT / key
    return files


def source_bytes(path):
    data = path.read_bytes()
    if path.suffix == ".py":
        tokens = tokenize.tokenize(BytesIO(data).readline)
        data = tokenize.untokenize(t for t in tokens if t.type != tokenize.COMMENT)
        compile(data, str(path), "exec")
    return data


def build(output, revision=None):
    digest = sha256()
    with ZipFile(output, "w", compression=ZIP_DEFLATED) as archive:
        for name, path in sorted(release_files().items()):
            data = source_bytes(path)
            digest.update(name.encode() + b"\0" + sha256(data).digest())
            archive.writestr(name, data)
        release = revision or digest.hexdigest()
        archive.writestr("release.txt", release + "\n")
    return release


def build_cloud_shell(output):
    """Bundle the backend-only deployment inputs for an authenticated Cloud Shell."""
    paths = set(release_files().values())
    paths.update(ROOT / "Backend" / name for name in (
        "deploy_azure.sh", "package_release.py", "verify_account_release.py",
    ))
    with ZipFile(output, "w", compression=ZIP_DEFLATED) as archive:
        for path in sorted(paths):
            data = source_bytes(path)
            if path.suffix == ".sh":
                data = data.replace(b"\r\n", b"\n")
            archive.writestr(path.relative_to(ROOT).as_posix(), data)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    options = parser.add_mutually_exclusive_group()
    options.add_argument("--revision", help="Release ID shared with a simultaneous website deployment")
    options.add_argument("--cloud-shell", action="store_true", help="Bundle the backend-only release runner and its inputs")
    args = parser.parse_args()
    if args.cloud_shell:
        build_cloud_shell(args.output)
        print(args.output)
    else:
        print(build(args.output, args.revision))
