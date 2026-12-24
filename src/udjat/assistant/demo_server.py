# Copyright (c) 2026 Udjat contributors. All rights reserved.
"""Loopback web demo for Udjat history, speech, and regressor integration."""
from collections import OrderedDict
import argparse
import base64
import csv
from dataclasses import asdict
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json
import os
import re
import secrets
import subprocess
from threading import Lock

from ..paths import DATA
from .azure_databricks import AzureDatabricks
from .demo_records import RecordChat
from .museum_chat import (HFGenerator, MuseumChat, Retriever, SentenceEmbedder, Speech, UDJAT_EXPORT,
                          build_knowledge, contains_profanity, language_of, load_udjat_export)


ROOT = Path(__file__).resolve().parent
STATIC = {"/": ("index.html", "text/html; charset=utf-8"),
          "/style.css": ("style.css", "text/css; charset=utf-8"),
          "/app.js": ("app.js", "text/javascript; charset=utf-8")}
SYSTEM_SPEECH = r"""
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$request = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::ReadLine())) | ConvertFrom-Json
$speech = New-Object System.Speech.Synthesis.SpeechSynthesizer
$stream = New-Object System.IO.MemoryStream
try {
    $voice = $speech.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.TwoLetterISOLanguageName -eq $request.language } | Select-Object -First 1
    if (-not $voice) { exit 3 }
    $speech.SelectVoice($voice.VoiceInfo.Name)
    $speech.SetOutputToWaveStream($stream)
    $speech.Speak($request.text)
    [Console]::Write([Convert]::ToBase64String($stream.ToArray()))
} finally {
    $speech.Dispose()
    $stream.Dispose()
}
"""


class NoVoice(ValueError):
    pass


def system_speech(text, language):
    payload = base64.b64encode(json.dumps({"text": text, "language": language}, ensure_ascii=False).encode())
    result = subprocess.run(["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", SYSTEM_SPEECH],
                            input=payload + b"\n", stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                            timeout=20, check=False, creationflags=subprocess.CREATE_NO_WINDOW)
    if result.returncode == 3:
        raise NoVoice("No Windows voice is installed for this language")
    if result.returncode:
        raise RuntimeError("Windows speech synthesis failed")
    audio = base64.b64decode(result.stdout, validate=True)
    if not audio.startswith(b"RIFF") or len(audio) < 44:
        raise RuntimeError("Speech did not return a WAV file")
    return audio


def hotel_csv_preview(path):
    if path.stat().st_size > 25 * 1024 * 1024:
        raise ValueError("Hotel CSV exceeds the demo preview limit of 25 MiB")
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        columns = reader.fieldnames or []
        if not columns or any(not name.strip() for name in columns) or len(set(columns)) != len(columns):
            raise ValueError("The hotel CSV needs unique, non-empty column names")
        rows, total = [], 0
        for total, row in enumerate(reader, 1):
            if None in row or any(value is None for value in row.values()):
                raise ValueError("The hotel CSV has an inconsistent row")
            if total <= 8:
                rows.append(row)
    return {"source": path.name, "total": total, "rows": rows, "columns": columns}


def hotel_csv_paths(data_dir=DATA):
    configured = os.environ.get("MUSEUM_HOTELS_CSV")
    if configured:
        path = Path(configured)
        return [path]
    paths = [data_dir / "hotels.csv", *sorted((data_dir / "hotels").glob("*.csv"))]
    return [path for path in paths if path.is_file()]


def hotel_previews(cloud, data_dir=DATA):
    tables = os.environ.get("MUSEUM_HOTELS_TABLE")
    if tables:
        if not cloud:
            raise ValueError("Configure the Azure Databricks connection for MUSEUM_HOTELS_TABLE")
        return [cloud.hotel_preview(table.strip()) for table in tables.split(",")]
    return [hotel_csv_preview(path) for path in hotel_csv_paths(data_dir)]


class Demo:
    def __init__(self, engine):
        self.engine = engine
        self.source = os.environ.get("MUSEUM_DATA_SOURCE", "snapshot")
        self.regressor = os.environ.get("MUSEUM_REGRESSOR_ENDPOINT", "")
        self.cloud = AzureDatabricks() if self.source == "azure-databricks" or self.regressor else None
        if self.source == "snapshot":
            tables = load_udjat_export(ROOT / "data" / UDJAT_EXPORT)
        elif self.source == "azure-databricks":
            tables = self.cloud.gold_tables(os.environ.get("DATABRICKS_GOLD_SCHEMA", "udjat.gold"))
        else:
            raise ValueError("MUSEUM_DATA_SOURCE must be snapshot or azure-databricks")
        self.knowledge = build_knowledge(tables)
        cache = os.environ.get("MUSEUM_MODEL_CACHE")
        offline = os.environ.get("MUSEUM_HF_OFFLINE") == "1"
        self.hf_speech = Speech(cache, offline) if os.environ.get("MUSEUM_SPEECH_ENGINE") == "hf" else None
        self.system_voice = os.name == "nt"
        self.sessions, self.speech_text = OrderedDict(), OrderedDict()
        self.lock, self.model_lock, self.speech_lock = Lock(), Lock(), Lock()
        if engine == "hf":
            self.retriever = Retriever(self.knowledge, SentenceEmbedder(cache_dir=cache, offline=offline))
            self.generator = HFGenerator(os.environ.get("MUSEUM_LLM_MODEL", "Qwen/Qwen3-0.6B"), cache_dir=cache, offline=offline)
        else:
            self.records = RecordChat(self.knowledge, tables)

    def metadata(self):
        return {"source": self.source, "engine": self.engine, "system_voice": self.system_voice,
                "speech_engine": "hf" if self.hf_speech else "system" if self.system_voice else "browser",
                "hotels": bool(os.environ.get("MUSEUM_HOTELS_TABLE") or hotel_csv_paths()),
                "regressor": bool(self.regressor),
                "report": self.knowledge.report,
                "artifacts": [{"id": key, "name": row["artifact_name"]} for key, row in sorted(
                    self.knowledge.artifacts.items(), key=lambda item: item[1]["artifact_name"].casefold())]}

    def ask(self, body):
        question, artifact_id = body.get("question"), body.get("artifact_id")
        session = body.get("session", "")
        language = body.get("language", "auto")
        if not isinstance(question, str) or not question.strip() or len(question) > 1200:
            raise ValueError("Enter a question containing 1 to 1,200 characters")
        if not isinstance(language, str) or (artifact_id is not None and (
                not isinstance(artifact_id, str) or artifact_id not in self.knowledge.artifacts)):
            raise ValueError("Unknown artifact or language")
        language_of(question, language)
        if not isinstance(session, str) or not re.fullmatch(r"[a-zA-Z0-9-]{24,64}", session):
            raise ValueError("Invalid demo session")
        with self.model_lock:
            if self.engine == "hf":
                chat = self.sessions.pop(session, None) or MuseumChat(self.retriever, self.generator)
                response = chat.ask(question, artifact_id=artifact_id, language=language)
                self.sessions[session] = chat
            else:
                previous = self.sessions.pop(session, None)
                response = self.records.ask(question, artifact_id=artifact_id, language=language,
                                            previous_artifact=previous if artifact_id is None else None)
                if response.status == "answer":
                    previous = next((ref["doc_id"].split(":")[1] for ref in response.citations
                                     if ref["doc_id"].startswith("artifact:")), None)
                self.sessions[session] = previous
            if len(self.sessions) > 96:
                self.sessions.popitem(last=False)
        result = asdict(response)
        result.pop("diagnostic")
        if response.status == "answer" and (self.system_voice or self.hf_speech) and not contains_profanity(response.text):
            answer_id = secrets.token_urlsafe(18)
            with self.lock:
                self.speech_text[answer_id] = (response.text, response.language)
                if len(self.speech_text) > 96:
                    self.speech_text.popitem(last=False)
            result["answer_id"] = answer_id
        return result

    def speak(self, token):
        with self.lock:
            value = self.speech_text.get(token)
        if not value:
            raise NoVoice("This answer is no longer available for speech")
        if self.hf_speech:
            with self.speech_lock:
                return self.hf_speech.synthesize(*value)
        return system_speech(*value)

    def hotels(self):
        cloud = self.cloud
        if cloud is None and os.environ.get("MUSEUM_HOTELS_TABLE"):
            cloud = AzureDatabricks()
        return hotel_previews(cloud)

    def regress(self, body):
        if not self.regressor:
            raise ValueError("The regression model is awaiting an endpoint")
        mime = body.get("mime_type")
        data = body.get("image_base64")
        if not isinstance(data, str) or not isinstance(mime, str) or len(data) > 4_200_000:
            raise ValueError("Choose a PNG, JPEG, or WebP image under 3 MiB")
        image = base64.b64decode(data, validate=True)
        detected = ("image/png" if image.startswith(b"\x89PNG\r\n\x1a\n") else
                    "image/jpeg" if image.startswith(b"\xff\xd8\xff") else
                    "image/webp" if image[:4] == b"RIFF" and image[8:12] == b"WEBP" else None)
        if detected != mime or not detected or len(image) > 3 * 1024 * 1024:
            raise ValueError("Choose a valid PNG, JPEG, or WebP image under 3 MiB")
        return self.cloud.regress(self.regressor, data, mime)


class Request(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        return

    def send(self, status, mime, data):
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Security-Policy", "default-src 'self'; img-src 'self' blob:; media-src 'self' blob:; frame-ancestors 'none'")
        self.end_headers()
        self.wfile.write(data)

    def json(self, status, data):
        self.send(status, "application/json; charset=utf-8", json.dumps(data, ensure_ascii=False).encode())

    def local_origin(self):
        port = self.server.server_port
        allowed = {f"localhost:{port}", f"127.0.0.1:{port}"}
        origin = self.headers.get("Origin")
        return self.headers.get("Host") in allowed and (not origin or origin in {"http://" + host for host in allowed})

    def do_GET(self):
        if not self.local_origin():
            return self.json(403, {"error": "Use the local demo address"})
        demo = self.server.demo
        if self.path in STATIC:
            file, mime = STATIC[self.path]
            return self.send(200, mime, (ROOT / "frontend" / file).read_bytes())
        if self.path == "/api/status":
            return self.json(200, demo.metadata())
        if self.path == "/api/hotels":
            try:
                datasets = demo.hotels()
            except (ValueError, RuntimeError, OSError, csv.Error):
                return self.json(503, {"error": "Hotel data is unavailable. Check the CSV or table configuration."})
            first = datasets[0] if datasets else {"rows": [], "total": 0, "source": None}
            return self.json(200, {**first, "datasets": datasets})
        if re.fullmatch(r"/api/speech/[a-zA-Z0-9_-]{24}", self.path):
            try:
                return self.send(200, "audio/wav", demo.speak(self.path.rsplit("/", 1)[1]))
            except NoVoice as exc:
                return self.json(422, {"error": str(exc)})
            except (ValueError, RuntimeError, OSError, ImportError, subprocess.SubprocessError):
                return self.json(503, {"error": "Speech synthesis is unavailable"})
        return self.json(404, {"error": "Page not found"})

    def do_POST(self):
        if not self.local_origin():
            return self.json(403, {"error": "Use the local demo address"})
        demo = self.server.demo
        if self.path not in {"/api/ask", "/api/regress"}:
            return self.json(404, {"error": "Page not found"})
        if self.headers.get_content_type() != "application/json":
            return self.json(415, {"error": "Send application/json"})
        try:
            size = int(self.headers.get("Content-Length", "0"))
            limit = 4_300_000 if self.path == "/api/regress" else 8192
            if size <= 0 or size > limit:
                return self.json(413, {"error": "Request size is outside the demo limits"})
            body = json.loads(self.rfile.read(size))
            if not isinstance(body, dict):
                raise ValueError("Expected a JSON object")
            output = demo.ask(body) if self.path == "/api/ask" else demo.regress(body)
            return self.json(200, output)
        except (ValueError, UnicodeError) as exc:
            return self.json(400, {"error": str(exc)})
        except (RuntimeError, OSError):
            return self.json(503, {"error": "The requested service is unavailable"})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8787)
    parser.add_argument("--engine", choices=("records", "hf"), default="records")
    parser.add_argument("--check-data", action="store_true", help="Validate the configured museum source without running the web server")
    args = parser.parse_args()
    try:
        demo = Demo("records" if args.check_data else args.engine)
    except (ValueError, RuntimeError, OSError) as exc:
        parser.exit(1, f"Demo could not start: {exc}\n")
    if args.check_data:
        print(json.dumps({"source": demo.source, "report": demo.knowledge.report}, indent=2))
        return
    with ThreadingHTTPServer(("127.0.0.1", args.port), Request) as server:
        server.demo = demo
        print(f"Udjat Museum demo at http://127.0.0.1:{server.server_port}", flush=True)
        server.serve_forever()


if __name__ == "__main__":
    main()
