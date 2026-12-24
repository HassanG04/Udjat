# Copyright (c) 2026 Udjat contributors. All rights reserved.
"""Add saved-trip and model-quality reporting to the existing Udjat PBIP project."""
import copy
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
MODEL = ROOT / "Udjat.SemanticModel" / "model.bim"


def write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2) + "\n", encoding="utf-8")


def main():
    model = json.loads(MODEL.read_text(encoding="utf-8"))
    tables = model["model"]["tables"]
    forecast = next(t for t in tables if t["name"] == "Forecast")
    expression = forecast["partitions"][0]["source"]["expression"]
    expression[:] = [line.replace('Name="destination_forecast"', 'Name="interest_forecast"') for line in expression]
    forecast["description"] = "Relative destination affinity from the latest complete model snapshot, with a rules fallback. Not bookings or calibrated visit probabilities."
    if not any(c["name"] == "Model status" for c in forecast["columns"]):
        forecast["columns"].append({"name": "Model status", "sourceColumn": "model_status", "dataType": "string", "summarizeBy": "none"})
    observed = [("Liked", "liking_travelers"), ("Wishlisted", "wishing_travelers"),
                ("Visited", "visiting_travelers")]
    for label, field in observed:
        if not any(c["sourceColumn"] == field for c in forecast["columns"]):
            forecast["columns"].append({"name": field, "sourceColumn": field, "dataType": "int64", "summarizeBy": "none"})
            forecast["measures"].append({"name": label, "expression": f"SUM('Forecast'[{field}])", "formatString": "#,0"})
    base = copy.deepcopy(forecast["partitions"][0])

    def table(name, view, columns, measures):
        partition = copy.deepcopy(base)
        partition["name"] = name
        partition["source"]["expression"] = [line.replace('Name="interest_forecast"', f'Name="{view}"') for line in partition["source"]["expression"]]
        result = {"name": name, "columns": [{"name": label, "sourceColumn": field, "dataType": dtype, "summarizeBy": "none"}
                                              for label, field, dtype in columns],
                  "measures": [{"name": label, "expression": dax, "formatString": fmt} for label, dax, fmt in measures],
                  "partitions": [partition]}
        tables[:] = [t for t in tables if t["name"] != name] + [result]

    table("Model health", "model_health", [
        ("Status", "status", "string"), ("Trained epoch", "trained_at", "int64"),
        ("Training rows", "training_rows", "int64"), ("Validation rows", "validation_rows", "int64"),
        ("Hit rate", "hit_rate_at_3", "double"), ("Baseline hit rate", "baseline_hit_rate_at_3", "double"),
        ("MRR", "mrr", "double"), ("Travelers", "modeled_travelers", "int64")], [
        ("Training status", 'SELECTEDVALUE(\'Model health\'[Status], "Not trained")', ""),
        ("Training examples", "COALESCE(MAX('Model health'[Training rows]), 0)", "#,0"),
        ("Validation examples", "COALESCE(MAX('Model health'[Validation rows]), 0)", "#,0"),
        ("Held-out hit rate at 3", "MAX('Model health'[Hit rate])", "0.0%"),
        ("Popularity baseline at 3", "MAX('Model health'[Baseline hit rate])", "0.0%"),
        ("Mean reciprocal rank", "MAX('Model health'[MRR])", "0.000"),
        ("Model snapshot travelers", "COALESCE(MAX('Model health'[Travelers]), 0)", "#,0"),
        ("Trained at UTC", "VAR t = MAX('Model health'[Trained epoch]) RETURN IF(NOT ISBLANK(t), DATE(1970,1,1) + DIVIDE(t,86400))", "yyyy-MM-dd HH:mm")])
    table("Trips", "trip_activity", [("UTC day", "activity_date", "dateTime"),
          ("Trip count", "saved_trips", "int64"), ("Planners", "trip_planners", "int64")], [
        ("Saved trips", "SUM('Trips'[Trip count])", "#,0"),
        ("Peak daily planners", "MAX('Trips'[Planners])", "#,0")])
    write(MODEL, model)
    page_id = "c305ab4f01104c0496ab"
    page = ROOT / "Udjat.Report" / "definition" / "pages" / page_id
    write(page / "page.json", {"$schema": "https://developer.microsoft.com/json-schemas/fabric/item/report/definition/page/2.0.0/schema.json",
                              "name": page_id, "displayName": "Model quality and saved trips", "displayOption": "FitToPage", "height": 720, "width": 1280})
    visual_schema = "https://developer.microsoft.com/json-schemas/fabric/item/report/definition/visualContainer/2.1.0/schema.json"
    cards = [("Model health", "Training status"), ("Model health", "Training examples"),
             ("Model health", "Validation examples"), ("Trips", "Saved trips"),
             ("Model health", "Held-out hit rate at 3"), ("Model health", "Popularity baseline at 3"),
             ("Model health", "Mean reciprocal rank"), ("Model health", "Model snapshot travelers")]
    for i, (entity, measure) in enumerate(cards):
        name = f"ab2c{i:016x}"
        field = {"Measure": {"Expression": {"SourceRef": {"Entity": entity}}, "Property": measure}}
        write(page / "visuals" / name / "visual.json", {"$schema": visual_schema, "name": name,
            "position": {"x": 20 + (i % 4) * 315, "y": 20 + (i // 4) * 175, "width": 300, "height": 155, "z": i, "tabOrder": i},
            "visual": {"visualType": "card", "query": {"queryState": {"Values": {"projections": [{"field": field, "queryRef": entity + "." + measure}]}}},
                       "visualContainerObjects": {"title": [{"properties": {"show": {"expr": {"Literal": {"Value": "true"}}},
                            "text": {"expr": {"Literal": {"Value": "'" + measure + "'"}}}}}]}}})
    # Reuse the existing, working chart structure; keep roles/format compatible.
    template = ROOT / "Udjat.Report/definition/pages/a105ab4f01104c0496ab/visuals/ab1c0000000000000005/visual.json"
    chart = json.loads(template.read_text(encoding="utf-8"))
    chart["name"] = "ab2c0000000000000010"
    chart["position"] = {"x": 20, "y": 380, "width": 1240, "height": 320, "z": 10, "tabOrder": 10}
    state = chart["visual"]["query"]["queryState"]
    state["Category"]["projections"][0]["field"]["Column"]["Expression"]["SourceRef"]["Entity"] = "Trips"
    state["Category"]["projections"][0]["queryRef"] = "Trips.UTC day"
    state["Y"]["projections"] = [{"field": {"Measure": {"Expression": {"SourceRef": {"Entity": "Trips"}}, "Property": "Saved trips"}}, "queryRef": "Trips.Saved trips"}]
    chart["visual"]["visualContainerObjects"]["title"][0]["properties"]["text"]["expr"]["Literal"]["Value"] = "'Saved personalized trips by UTC day'"
    write(page / "visuals" / chart["name"] / "visual.json", chart)
    pages_path = page.parent / "pages.json"
    pages = json.loads(pages_path.read_text(encoding="utf-8"))
    if page_id not in pages["pageOrder"]:
        pages["pageOrder"].append(page_id)
    write(pages_path, pages)
    forecast_page = page.parent / "b205ab4f01104c0496ab"
    metadata = json.loads((forecast_page / "page.json").read_text(encoding="utf-8"))
    metadata["displayName"] = "Destination interest"
    write(forecast_page / "page.json", metadata)
    chart_path = forecast_page / "visuals/ab1c0000000000000007/visual.json"
    forecast_chart = json.loads(chart_path.read_text(encoding="utf-8"))
    forecast_chart["position"]["height"] = 320
    forecast_chart["visual"]["visualContainerObjects"]["title"][0]["properties"]["text"]["expr"]["Literal"]["Value"] = "'Predicted destination interest'"
    write(chart_path, forecast_chart)
    observed_chart = copy.deepcopy(forecast_chart)
    observed_chart["name"] = "ab1c0000000000000011"
    observed_chart["position"].update(y=360, height=335, z=11, tabOrder=11)
    visual = observed_chart["visual"]
    visual["visualType"] = "clusteredBarChart"
    visual["query"]["queryState"]["Y"]["projections"] = [
        {"field": {"Measure": {"Expression": {"SourceRef": {"Entity": "Forecast"}}, "Property": label}},
         "queryRef": f"Forecast.{label}"} for label, _ in observed]
    visual["visualContainerObjects"]["title"][0]["properties"]["text"]["expr"]["Literal"]["Value"] = "'Travelers by museum and action · Last 180 days'"
    write(forecast_page / "visuals" / observed_chart["name"] / "visual.json", observed_chart)
    print("Updated Udjat PBIP: activity, interest affinity, and model-quality/saved-trip pages.")


if __name__ == "__main__":
    main()
