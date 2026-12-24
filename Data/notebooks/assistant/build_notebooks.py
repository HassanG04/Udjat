# Copyright (c) 2026 Udjat contributors. All rights reserved.
"""Build standalone, importable Databricks notebooks from the tested Python core."""
import json
from pathlib import Path

OUTPUT = Path(__file__).resolve().parent
CORE = OUTPUT.parents[2] / "src" / "udjat" / "assistant" / "museum_chat.py"


def md(text):
    return {"cell_type": "markdown", "metadata": {}, "source": text.strip().splitlines(True)}


def code(text):
    return {"cell_type": "code", "metadata": {}, "source": text.strip().splitlines(True),
            "execution_count": None, "outputs": []}


def save(name, cells):
    for index, cell in enumerate(cells):
        cell["id"] = f"cell-{index:03d}"
    payload = {"cells": cells, "nbformat": 4, "nbformat_minor": 5,
               "metadata": {"kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"},
                            "language_info": {"name": "python"}}}
    (OUTPUT / name).write_text(json.dumps(payload, ensure_ascii=False, indent=1), encoding="utf-8")


intro = md("""
# Talking Museum — Databricks Free Edition

Hugging Face weights execute on **Databricks notebook compute**. No third-party
inference API is used. Databricks provides cloud hosting; the visitor still needs
internet access. This notebook is a development demo, not a continuously hosted app.

Run cells in order. Choose a writable Unity Catalog volume and set `PROJECT_ROOT`.
Upload `data/udjat_gold_export.csv` into the volume's project `data` folder to
use Habiba's downloaded snapshot. Select `SOURCE_MODE = "tables"` to read the
live `udjat.gold` tables in Habiba's workspace. Select `"csv"` for the older
five-file export.

Free Edition uses serverless compute. If GPU/AI Runtime is offered in the compute
selector, it can be tested; ordinary serverless CPU compute is the starting path.
Limited resources, download restrictions, and quotas may prevent model execution.
The preflight checks report these limits instead of assuming a GPU is available.
""")
install = code('''
%pip install "transformers>=4.51,<5" "sentence-transformers>=4,<6" "torch>=2.6,<3" "numpy>=1.26,<3" "accelerate>=1,<2" "uroman>=1.3,<2" "psutil>=6,<8"
''')
restart_note = md("""
Run the next cell once after installation. Restarting clears Python variables;
continue with configuration afterwards. For later chat turns rerun only the chat
cell, rather than installation or restart.
""")
restart = code("dbutils.library.restartPython()")
configuration = code('''
from pathlib import Path
import os

# REQUIRED: replace placeholders with an EXISTING Unity Catalog volume path.
# Example shape only: /Volumes/my_catalog/my_schema/my_volume/museum_assistant
PROJECT_ROOT = "/Volumes/<catalog>/<schema>/<volume>/museum_assistant"
SOURCE_MODE = "udjat_export"  # "udjat_export", "tables", or "csv"
CSV_DIR = PROJECT_ROOT + "/data"
UDJAT_EXPORT_PATH = CSV_DIR + "/udjat_gold_export.csv"

# Used only when SOURCE_MODE == "tables".
TABLE_NAMES = {
    "artifact": "udjat.gold.artifact",
    "person": "udjat.gold.person",
    "person_artifact": "udjat.gold.person_artifact",
    "museum": "udjat.gold.museum",
    "museum_ticket": "udjat.gold.museum_ticket",
}

# 0.6B is a low-memory PIPELINE SMOKE TEST, not a quality-approved museum model.
# After checking memory, benchmark Qwen/Qwen3-1.7B or Qwen/Qwen3-4B for better quality.
LLM_MODEL = "Qwen/Qwen3-0.6B"
EMBEDDING_MODEL = "intfloat/multilingual-e5-small"
DEVICE = "auto"  # auto uses CUDA when available, otherwise CPU
OFFLINE = False  # True only AFTER all selected models have been downloaded here

if "<" in PROJECT_ROOT or not PROJECT_ROOT.startswith("/Volumes/"):
    raise ValueError("Set PROJECT_ROOT to an existing /Volumes/catalog/schema/volume/... path first")
if SOURCE_MODE not in {"udjat_export", "csv", "tables"}:
    raise ValueError("SOURCE_MODE must be udjat_export, csv, or tables")
root = Path(PROJECT_ROOT)
root.mkdir(parents=True, exist_ok=True)
CACHE_DIR = str(root / "hf_cache")
INDEX_DIR = str(root / "retrieval_index")
os.environ["HF_HOME"] = CACHE_DIR
os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
if OFFLINE:
    os.environ["HF_HUB_OFFLINE"] = "1"
else:
    os.environ.pop("HF_HUB_OFFLINE", None)
print("Configuration ready. Output and model cache:", PROJECT_ROOT)
''')
preflight = code('''
import json, platform, time, importlib.metadata
import psutil, torch

report = {
    "python": platform.python_version(),
    "cpu_count": os.cpu_count(),
    "host_available_ram_gib": round(psutil.virtual_memory().available / 2**30, 2),
    "cuda_available": torch.cuda.is_available(),
    "selected_llm": LLM_MODEL,
    "offline_mode": OFFLINE,
}
# Host RAM may overstate a serverless session's allowance. Report cgroup limits too.
for filename in ("/sys/fs/cgroup/memory.max", "/sys/fs/cgroup/memory/memory.limit_in_bytes"):
    try:
        raw = Path(filename).read_text().strip()
        if raw.isdigit() and int(raw) < 2**60:
            report["container_ram_limit_gib"] = round(int(raw) / 2**30, 2)
            break
    except OSError:
        pass
if torch.cuda.is_available():
    props = torch.cuda.get_device_properties(0)
    report["gpu"] = props.name
    report["gpu_memory_gib"] = round(props.total_memory / 2**30, 2)
for package in ("torch", "transformers", "sentence-transformers", "accelerate", "uroman"):
    report[package] = importlib.metadata.version(package)

test_file = root / "preflight_write_test.txt"
test_file.write_text("Museum prototype volume write test", encoding="utf-8")
test_file.unlink()
report["volume_writable"] = True

from huggingface_hub import hf_hub_download
try:
    probe = hf_hub_download(LLM_MODEL, "config.json", cache_dir=CACHE_DIR,
                            local_files_only=OFFLINE, etag_timeout=15)
    report["hf_small_file_check"] = "passed (cached or downloaded); full weights still need testing"
except Exception as exc:
    report["hf_small_file_check"] = "failed: " + type(exc).__name__
    print("Hugging Face access failed. Check notebook network permissions/verification or upload the complete model snapshot to the volume. Do not replace it with an external inference API.")
print(json.dumps(report, indent=2))
(root / "preflight_report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
''')
save("00_Check_Databricks.ipynb", [intro, install, restart_note, restart, configuration, preflight,
    md("""## Next step
If the check succeeds, import `01_Museum_Assistant.ipynb` and use the same
configuration. If it fails, retain `preflight_report.json` and the exception type.
A successful small-file check does not establish that large model downloads,
available RAM, or GPU execution will work. The next notebook checks actual loading.
""")])

load_data = code('''
if SOURCE_MODE == "udjat_export":
    tables = load_udjat_export(UDJAT_EXPORT_PATH)
elif SOURCE_MODE == "csv":
    tables = load_csvs(CSV_DIR)
else:
    tables = load_tables(spark, TABLE_NAMES)
knowledge = build_knowledge(tables)
print("Dataset:", UDJAT_EXPORT_PATH if SOURCE_MODE == "udjat_export" else SOURCE_MODE)
print(json.dumps(knowledge.report, indent=2))
''')
embedding = code('''
embedding_started = time.monotonic()
embedder = SentenceEmbedder(EMBEDDING_MODEL, cache_dir=CACHE_DIR, offline=OFFLINE)
index_path = Path(INDEX_DIR)
if (index_path / "index.json").exists():
    try:
        retriever = Retriever.load(INDEX_DIR, embedder)
        if retriever.knowledge.fingerprint() != knowledge.fingerprint():
            raise ValueError("Gold records changed")
        print("Loaded matching saved embeddings")
    except (ValueError, OSError):
        retriever = Retriever(knowledge, embedder)
        retriever.save(INDEX_DIR)
        print("Rebuilt embeddings for changed data or configuration")
else:
    retriever = Retriever(knowledge, embedder)
    retriever.save(INDEX_DIR)
print("Retrieval ready in", round(time.monotonic() - embedding_started, 2), "seconds")
''')
retrieval_test = code('''
# Inspect these results BEFORE loading the LLM. The scores are similarities,
# not confidence probabilities. There is no universal rejection threshold.
for query in ("What material is Tutankhamun's dagger made of?", "مم صُنع خنجر توت عنخ آمون؟"):
    print("\\nQUESTION:", query)
    for hit in retriever.search(query, artifact_id="1", top_k=3):
        print(round(hit.score, 3), hit.document.id, hit.document.text[:350])
if "dendera" in knowledge.museums:
    print("\\nQUESTION: What is the Dendera Zodiac?")
    for hit in retriever.search("What is the Dendera Zodiac?", museum_id="dendera", top_k=3):
        print(round(hit.score, 3), hit.document.id, hit.document.text[:350])
''')
load_llm = code('''
# This downloads weights to the Databricks volume and executes them HERE.
# CPU float32 weights alone are roughly 2.4 GB (0.6B), 6.8 GB (1.7B), or
# 16 GB (4B), before runtime/context overhead. GPU float16 weights need less.
# If loading fails, keep retrieval results and adjust the model/compute.
llm_started = time.monotonic()
generator = HFGenerator(LLM_MODEL, cache_dir=CACHE_DIR, offline=OFFLINE, device=DEVICE)
chat = MuseumChat(retriever, generator)
speech = Speech(cache_dir=CACHE_DIR, offline=OFFLINE)
print("Loaded", LLM_MODEL, "on", generator.device, "in", round(time.monotonic() - llm_started, 2), "seconds")
''')
widgets = code('''
# Run this cell once. The next cell handles each visitor turn.
artifact_choices = ["Guide"] + [f"{aid} | {row['artifact_name']}" for aid, row in
    sorted(knowledge.artifacts.items(), key=lambda item: item[1]["artifact_name"].casefold())]
dbutils.widgets.dropdown("artifact", "Guide", artifact_choices, "Artifact / القطعة")
dbutils.widgets.dropdown("language", "auto", ["auto", "en", "ar"], "Language / اللغة")
dbutils.widgets.text("question", "What is the Dendera Zodiac?", "Question / السؤال")
dbutils.widgets.dropdown("speech", "on", ["on", "off"], "Read answer aloud / الصوت")
dbutils.widgets.dropdown("reset_history", "no", ["no", "yes"], "Clear chat before this turn")
''')
chat_turn = code('''
# CHAT TURN: change the widgets above, then rerun ONLY this cell.
# When using reset_history=yes, switch it back to no for follow-up questions.
if dbutils.widgets.get("reset_history") == "yes":
    chat.reset()
choice = dbutils.widgets.get("artifact")
selected_id = None if choice == "Guide" else choice.split(" | ", 1)[0]
reply = chat.ask(dbutils.widgets.get("question"), artifact_id=selected_id,
                 language=dbutils.widgets.get("language"))
audio = None
if dbutils.widgets.get("speech") == "on" and reply.status == "answer":
    try:
        audio = speech.synthesize(reply.text, reply.language)
    except Exception as exc:
        print("Speech generation failed; the text reply is still available:", type(exc).__name__)
displayHTML(reply_html(reply, audio))
print("Developer check:", {"status": reply.status, "seconds": reply.latency_seconds,
                           "diagnostic": reply.diagnostic})
''')
history = code('''
# Optional: view session history. Selecting a different artifact clears it.
for turn in chat.history:
    print(turn["role"].upper() + ":", turn["content"])
''')
cases = json.loads((OUTPUT / "evaluation_cases.json").read_text(encoding="utf-8"))
evaluate = code('''
# Explicit opt-in: evaluation runs multiple generations and consumes compute quota.
RUN_EVALUATION = False
EVALUATION_CASES = ''' + repr(cases) + '''
if RUN_EVALUATION:
    results = []
    for case in EVALUATION_CASES:
        if case.get("artifact_id") and case["artifact_id"] not in knowledge.artifacts:
            print("Skipped; artifact is absent from this snapshot:", case["question"])
            continue
        evaluator = MuseumChat(retriever, generator)  # isolate each case's history
        reply = evaluator.ask(case["question"], artifact_id=case.get("artifact_id"),
                               museum_id=case.get("museum_id"), language=case["language"])
        results.append({**case, "actual_status": reply.status,
                        "status_match": reply.status == case["expected_status"],
                        "answer": reply.text, "citations": reply.citations,
                        "seconds": reply.latency_seconds, "diagnostic": reply.diagnostic})
    (root / "evaluation_results.json").write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding="utf-8")
    for row in results:
        print(row["status_match"], row["question"], "=>", row["actual_status"], row["answer"])
    print("Status checks:", sum(r["status_match"] for r in results), "/", len(results))
    print("A status match is NOT a factual-quality score. Review the answers, Arabic, and citations manually.")
else:
    print("Set RUN_EVALUATION=True after the first successful chat turn.")
''')
tts_test = code('''
# Optional dedicated voice test. MMS model licenses are CC BY-NC 4.0.
RUN_VOICE_TEST = False
if RUN_VOICE_TEST:
    samples = {"en": "My blade is made from meteoritic iron.",
               "ar": "نصلي مصنوع من الحديد النيزكي."}
    for language, text in samples.items():
        audio = speech.synthesize(text, language)
        output = root / f"voice_test_{language}.wav"
        output.write_bytes(audio)
        displayHTML(reply_html(Reply("voice_test", text, language), audio))
        print("Saved", output)
''')

save("01_Museum_Assistant.ipynb", [
    intro, install, restart_note, restart, configuration, preflight,
    md("## Application core\nThis cell embeds the same code as `museum_chat.py`, so this notebook needs no workspace Python imports."),
    code(CORE.read_text(encoding="utf-8").replace(
        "from udjat.private_prompts import instruction",
        'import os\n_private = json.loads(Path(os.environ["UDJAT_PROMPTS_FILE"]).read_text(encoding="utf-8"))\n'
        'def instruction(name, **kwargs):\n    return _private[name]'
    )),
    md("## Prepare the gold-data retrieval view\nLow-confidence links are counted and excluded from relationship evidence. Missing facts stay missing."),
    load_data,
    md("## Multilingual retrieval\nThis step downloads the embedding model on first use. At this dataset size an exact vector scan avoids a separate search service."),
    embedding, retrieval_test,
    md("## Load the conversational model\nThe 0.6B default checks the pipeline with lower memory. It may fail JSON, Arabic, or factual-quality tests. A functioning pipeline does not establish model quality."),
    load_llm,
    md("## Ask the museum guide\nEnter an English or Arabic question and run the chat-turn cell. Play the audio beneath the answer. Speech downloads the voice for that language on first use. Select an artifact to hear it speak in first person. Changing the artifact clears history."),
    widgets, chat_turn, history,
    md("## Evaluate before demonstration\nThe evaluation covers historical questions about the new sites, citations, Arabic, scope, missing creators, and dated ticket prices. Review the answers with the real model."),
    evaluate, tts_test,
    md("""## Next deployment step
Keep this notebook as the developer demo. Once actual memory, latency, and quality
are measured, choose a cloud app/serving setup compatible with your account.
Free Edition GPU model-serving endpoints are unavailable; limited notebook GPU
access, if offered, does not establish that continuous GPU serving is supported.
Do not use a public tunnel or a third-party inference provider as an automatic fallback.
""")
])
print("Built", ", ".join(p.name for p in sorted(OUTPUT.glob("*.ipynb"))))
