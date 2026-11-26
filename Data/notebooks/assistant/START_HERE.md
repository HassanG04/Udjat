# Talking Museum — first Databricks run

1. Open your Databricks workspace. Create a Python notebook or import
   `00_Check_Databricks.ipynb` from this directory using **Workspace → Import → File**.
2. Attach **Serverless** compute. If the notebook selector offers **Serverless GPU**
   or **AI Runtime**, note the options; this starter also has a CPU path.
3. In Catalog Explorer, choose a volume you can write to and create a
   `museum_assistant/data` folder inside it. Upload the project's
   `src/udjat/assistant/data/udjat_gold_export.csv`
   to that folder and keep `SOURCE_MODE = "udjat_export"` to use the downloaded
   snapshot. In Habiba's workspace you can instead set `SOURCE_MODE = "tables"`
   to read the five `udjat.gold` tables directly.
4. In the notebook configuration cell, replace `PROJECT_ROOT` with your actual
   `/Volumes/catalog/schema/volume/museum_assistant` path. This is a cloud path;
   local files need to be uploaded to that volume.
5. Run the dependency-install cell, the restart cell once, configuration, then the
   preflight cell. It reports CPU/GPU, memory, package versions, writable storage,
   and whether a small Hugging Face model file can be accessed.
6. If preflight succeeds, import `01_Museum_Assistant.ipynb`. Use the same
   configuration and run cells through retrieval. Inspect the English and Arabic
   evidence before loading the LLM.
7. Load the LLM, create the chat widgets, then run the **CHAT TURN** cell. Try
   “What is the Dendera Zodiac?” in `Guide` mode. Change the question and rerun
   that cell for follow-ups.
8. Click **Play** below the answer. Speech is on by default and downloads the
   English or Arabic voice when first used. The `speech` widget controls playback availability.
9. Enable `RUN_EVALUATION` to run the provided real-model checks. Review the cited
   answers and listen to the Arabic and English samples.

The supplied default `Qwen/Qwen3-0.6B` is a low-memory smoke-test model. It is not
quality-approved. If compute allows, compare `Qwen/Qwen3-1.7B` and `Qwen/Qwen3-4B`.
The program does not silently switch to an external inference API if loading fails.

## If preflight or model loading fails

- **Volume error:** check the path and CREATE VOLUME / READ VOLUME / WRITE VOLUME
  permissions. Use Catalog Explorer to locate the actual volume path.
- **Hugging Face download blocked:** check whether your workspace offers identity
  verification and additional access. A small-file success does not guarantee
  large model-weight downloads. Another path is to upload a complete model snapshot
  and set the corresponding model setting to its absolute volume directory.
- **Model not cached in offline mode:** set `OFFLINE=False` for initial downloads,
  or upload the complete model directory, including tokenizers and configuration.
- **Not enough memory:** keep retrieval results, record the preflight output, and
  use a smaller model or an available GPU notebook session. CPU weights use float32;
  the 0.6B, 1.7B, and 4B models need roughly 2.4, 6.8, and 16 GB for weights alone.
- **Every question produces “not enough information”:** inspect the developer
  diagnostic and raw model quality through evaluation. Small models can fail the
  JSON or grounding checks. Do not disable evidence checks to mask those failures.
- **Speech fails:** text stays available. Keep the exception type and test the
  voice cell independently. Arabic MMS tokenization uses the `uroman` dependency.

If support is needed, send the preflight report and exception type, with any account
identifiers removed. Do not send access tokens or credentials.

This is an importable development workflow. No notebook has been run in your
Databricks workspace and no visitor-facing application has been deployed yet.
