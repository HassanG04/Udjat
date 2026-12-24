# Copyright (c) 2026 Udjat contributors. All rights reserved.
"""Build a local import-mode Udjat report from the four aggregate reporting views."""

from contextlib import closing
import json
from pathlib import Path
import shutil
import sys

HERE = Path(__file__).resolve().parent
PROJECT = HERE.parents[1]
sys.path.insert(0, str(PROJECT / "src"))
sys.path.insert(0, str(PROJECT / "Backend"))

from dotenv import load_dotenv
from account_store import SnapshotStore, configured_store


VIEWS = {"Activity": "daily_activity", "Forecast": "interest_forecast",
         "Model health": "model_health", "Trips": "trip_activity"}
M_TYPES = {"int64": "Int64.Type", "string": "type text",
           "dateTime": "type datetime", "double": "type number"}


def m_text(value):
    return '"' + str(value).replace("#(", "#(#)(").replace('"', '""') + '"'


def build(store, output):
    output.mkdir(parents=True, exist_ok=True)
    data_path = output.resolve() / "analytics.json"
    model = json.loads((HERE / "Udjat.SemanticModel/model.bim").read_text(encoding="utf-8"))
    data = {}
    with closing(store.connect()) as db:
        db.execute("BEGIN")  # All report tables reflect the same database read.
        for table in model["model"]["tables"]:
            view = VIEWS[table["name"]]
            columns = [column["sourceColumn"] for column in table["columns"]]
            sql = f"SELECT {','.join(columns)} FROM udjat.analytics.{view}"
            data[view] = [dict(row) for row in db.execute(store.local_sql(sql))]
            names = ", ".join(map(m_text, columns))
            types = ", ".join("{" + m_text(c["sourceColumn"]) + ", " + M_TYPES[c["dataType"]] + "}"
                              for c in table["columns"])
            partition, = table["partitions"]
            partition["mode"] = "import"
            partition["source"]["expression"] = [
                "let", f"    Source = Json.Document(File.Contents({m_text(data_path)})),",
                f"    Rows = Table.FromRecords(Source[{view}], {{{names}}}, MissingField.UseNull)",
                "in", f'    Table.TransformColumnTypes(Rows, {{{types}}}, "en-US")',
            ]
    temp = data_path.with_suffix(".json.tmp")
    temp.write_text(json.dumps(data, ensure_ascii=False, allow_nan=False), encoding="utf-8")
    temp.replace(data_path)
    shutil.copytree(HERE / "Udjat.Report", output / "Udjat.Report", dirs_exist_ok=True,
                    ignore=shutil.ignore_patterns(".pbi"))
    destination = output / "Udjat.SemanticModel"
    destination.mkdir(exist_ok=True)
    shutil.copyfile(HERE / "Udjat.SemanticModel/definition.pbism", destination / "definition.pbism")
    (destination / "model.bim").write_text(json.dumps(model, indent=2), encoding="utf-8")
    report = output / "Udjat.pbip"
    shutil.copyfile(HERE / "Udjat.pbip", report)
    return report


if __name__ == "__main__":
    load_dotenv(PROJECT / ".env")
    store = configured_store()
    if not isinstance(store, SnapshotStore):
        sys.exit("Set UDJAT_DATA_SOURCE=snapshot to build the local report.")
    print(build(store, store.path.parent / "PowerBI"))
