import csv
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock, patch

from udjat.assistant.azure_databricks import AzureDatabricks, qualified_name
from udjat.assistant.demo_server import ROOT as ASSISTANT_ROOT, Demo, hotel_previews
from udjat.assistant.museum_chat import UDJAT_EXPORT


class DemoTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.app = Demo("records")

    def ask(self, question):
        return self.app.ask({"question": question, "session": "test-session-for-udjat-001"})

    def test_returns_cited_history_and_mentions_the_original_location(self):
        reply = self.ask("What is the Dendera Zodiac, and where is the original now?")
        self.assertEqual(reply["status"], "answer")
        self.assertIn("the Louvre", reply["text"])
        self.assertTrue(all(ref["doc_id"].startswith("artifact:59:") for ref in reply["citations"]))

    def test_out_of_scope_profanity_and_false_premise_get_no_audio(self):
        for question, status in (("What's the color of the sky?", "out_of_scope"),
                                 ("F**k, what's the Dendera Zodiac?", "blocked"),
                                 ("When did Napoleon build the Great Pyramid of Khufu?", "insufficient")):
            with self.subTest(question=question):
                reply = self.ask(question)
                self.assertEqual(reply["status"], status)
                self.assertFalse(reply["citations"])
                self.assertNotIn("answer_id", reply)

    def test_azure_loader_checks_complete_typed_results(self):
        with (ASSISTANT_ROOT / "data" / UDJAT_EXPORT).open(encoding="utf-8-sig", newline="") as stream:
            data = [[row["source_table"], row["row_json"], row["source_row_count"]]
                    for row in csv.DictReader(stream)]
        adapter = AzureDatabricks.__new__(AzureDatabricks)
        adapter.query = lambda sql: data
        self.assertEqual(len(adapter.gold_tables("udjat.gold")["artifact"]), 108)
        data.pop()
        with self.assertRaisesRegex(ValueError, "incomplete"):
            adapter.gold_tables("udjat.gold")

    def test_azure_identifier_is_quoted_and_rejects_sql(self):
        self.assertEqual(qualified_name("udjat.gold.artifact", 3), "`udjat`.`gold`.`artifact`")
        with self.assertRaises(ValueError):
            qualified_name("udjat.gold.artifact; select 1", 3)

    def test_azure_sql_reads_multiple_chunks_and_detects_missing_rows(self):
        adapter = AzureDatabricks.__new__(AzureDatabricks)
        adapter.warehouse = "example"
        initial = {"status": {"state": "SUCCEEDED"}, "statement_id": "test-statement",
                   "manifest": {"total_row_count": 2},
                   "result": {"data_array": [["first"]], "row_offset": 0, "next_chunk_index": 1}}
        adapter._request = Mock(side_effect=[initial, {"data_array": [["second"]], "row_offset": 1}])
        self.assertEqual(adapter.query("SELECT 1"), [["first"], ["second"]])
        adapter._request.assert_called_with("GET", "/api/2.0/sql/statements/test-statement/result/chunks/1")
        adapter._request.side_effect = [initial, {"data_array": [], "row_offset": 1}]
        with self.assertRaisesRegex(RuntimeError, "incomplete"):
            adapter.query("SELECT 1")

    def test_azure_oauth_reuses_and_refreshes_workspace_token(self):
        environment = {"DATABRICKS_HOST": "adb-123.0.azuredatabricks.net", "DATABRICKS_TOKEN": "",
                       "DATABRICKS_CLIENT_ID": "client", "DATABRICKS_CLIENT_SECRET": "secret"}
        with patch.dict(os.environ, environment):
            adapter = AzureDatabricks()
        adapter._exchange = Mock(side_effect=[{"access_token": "first", "expires_in": 3600},
                                             {"access_token": "second", "expires_in": 3600}])
        self.assertEqual(adapter._access_token(), "first")
        self.assertEqual(adapter._access_token(), "first")
        self.assertEqual(adapter._exchange.call_count, 1)
        self.assertEqual(adapter._exchange.call_args.args[:2], ("POST", "/oidc/v1/token"))
        adapter.oauth_expires = 0
        self.assertEqual(adapter._access_token(), "second")

    def test_regressor_returns_the_model_number(self):
        adapter = AzureDatabricks.__new__(AzureDatabricks)
        adapter._request = Mock()
        for response in ({"predictions": [-12.5]}, {"predictions": [{"prediction": -12.5}]}):
            adapter._request.return_value = response
            self.assertEqual(adapter.regress("artifact-regressor", "data", "image/png"), {"prediction": -12.5})
        adapter._request.assert_called_with("POST", "/serving-endpoints/artifact-regressor/invocations", {
            "dataframe_records": [{"image_base64": "data", "mime_type": "image/png"}],
        })

    def test_regressor_rejects_invalid_outputs(self):
        adapter = AzureDatabricks.__new__(AzureDatabricks)
        adapter._request = Mock()
        for predictions in ([], [1, 2], [float("nan")], [True], [23**500], [{"label": "temple"}]):
            with self.subTest(predictions=predictions):
                adapter._request.return_value = {"predictions": predictions}
                with self.assertRaises(RuntimeError):
                    adapter.regress("artifact-regressor", "data", "image/png")

    def test_multiple_hotel_csvs_keep_their_own_previews(self):
        with TemporaryDirectory() as directory, patch.dict(os.environ, {"MUSEUM_HOTELS_CSV": "", "MUSEUM_HOTELS_TABLE": ""}):
            root = Path(directory)
            (root / "hotels").mkdir()
            (root / "hotels.csv").write_text("name,city\na,Giza\n", encoding="utf-8")
            (root / "hotels" / "reviews.csv").write_text("hotel_id,stars\na,4\nb,5\n", encoding="utf-8")
            listings, reviews = hotel_previews(None, root)
            self.assertEqual((listings["source"], listings["total"], listings["columns"]), ("hotels.csv", 1, ["name", "city"]))
            self.assertEqual((reviews["source"], reviews["total"], len(reviews["rows"])), ("reviews.csv", 2, 2))


if __name__ == "__main__":
    unittest.main()
