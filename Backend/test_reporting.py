"""Check report bindings against the actual analytics SQL, not sample CSV columns."""
import ast
from importlib.util import module_from_spec, spec_from_file_location
import json
from pathlib import Path
import re
from tempfile import TemporaryDirectory
import unittest

import app  # Sets up the backend package paths just as the service does.
from account_store import SnapshotStore

ROOT = Path(__file__).resolve().parents[1]


class ReportingTests(unittest.TestCase):
    def test_local_report_loads_only_aggregates_and_handles_empty_activity(self):
        spec = spec_from_file_location("build_local", ROOT / "Analytics/PowerBI/build_local.py")
        builder = module_from_spec(spec)
        spec.loader.exec_module(builder)
        with TemporaryDirectory() as directory:
            folder = Path(directory)
            store = SnapshotStore(folder / "db.sqlite3")
            store.migrate()
            report = builder.build(store, folder / "report")
            data = json.loads((report.parent / "analytics.json").read_text(encoding="utf-8"))
            self.assertEqual(set(data), set(builder.VIEWS.values()))
            self.assertEqual(data["daily_activity"], [])
            self.assertTrue(data["interest_forecast"])
            model = json.loads((report.parent / "Udjat.SemanticModel/model.bim").read_text())
            for table in model["model"]["tables"]:
                partition, = table["partitions"]
                self.assertEqual(partition["mode"], "import")
                expression = "\n".join(partition["source"]["expression"])
                self.assertIn(str(report.parent / "analytics.json"), expression)
                fields = {column["sourceColumn"] for column in table["columns"]}
                self.assertFalse({"user_id", "email", "password_hash", "token_hash"} & fields)
                for row in data[builder.VIEWS[table["name"]]]:
                    self.assertEqual(set(row), fields)

    def test_semantic_model_columns_exist_in_analytics_views(self):
        model = json.loads((ROOT / "Analytics/PowerBI/Udjat.SemanticModel/model.bim").read_text())
        with TemporaryDirectory() as temporary:
            store = SnapshotStore(Path(temporary) / "report.db")
            store.migrate()
            for table in model["model"]["tables"]:
                expression = "\n".join(table["partitions"][0]["source"]["expression"])
                view = re.findall(r'Name="(daily_activity|interest_forecast|model_health|trip_activity)"', expression)[-1]
                columns = [c["sourceColumn"] for c in table["columns"]]
                store.rows(f"SELECT {','.join(columns)} FROM udjat.analytics.{view} LIMIT 0")
                self.assertFalse({"email", "password_hash", "token_hash", "user_id"} & set(columns))

    def test_all_visual_fields_resolve_to_semantic_model(self):
        root = ROOT / "Analytics/PowerBI"
        model = json.loads((root / "Udjat.SemanticModel/model.bim").read_text())
        fields = {t["name"]: {"Column": {c["name"] for c in t["columns"]}, "Measure": {m["name"] for m in t.get("measures", [])}} for t in model["model"]["tables"]}
        pages = root / "Udjat.Report/definition/pages"
        metadata = json.loads((pages / "pages.json").read_text())
        self.assertEqual(len(metadata["pageOrder"]), 3)
        for path in pages.glob("*/visuals/*/visual.json"):
            visual = json.loads(path.read_text())
            for state in visual["visual"]["query"]["queryState"].values():
                for projection in state["projections"]:
                    kind, ref = next(iter(projection["field"].items()))
                    entity = ref["Expression"]["SourceRef"]["Entity"]
                    self.assertIn(ref["Property"], fields[entity][kind], str(path))

    def test_databricks_notebooks_embed_current_sources(self):
        folder = ROOT / "Analytics/Databricks"
        schema = (ROOT / "Backend/account_schema.sql").read_text(encoding="utf-8")
        tree = ast.parse((folder / "01_initialize_accounts.py").read_text(encoding="utf-8"))
        value = next(n.value.value for n in tree.body if isinstance(n, ast.Assign) and any(isinstance(t, ast.Name) and t.id == "SCHEMA_SQL" for t in n.targets))
        self.assertEqual(value, schema)
        source = (ROOT / "Backend/interests.py").read_text(encoding="utf-8")
        self.assertIn(source, (folder / "02_train_interests.py").read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
