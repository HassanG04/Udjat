"""The public catalog can degrade without switching the account database."""
from pathlib import Path
from unittest.mock import MagicMock, patch

from account_store import DatabricksStore, configured_store
from catalog import Catalog, database_error_code

ROOT = Path(__file__).resolve().parents[1]


def test_failed_startup_and_account_isolation(monkeypatch):
    monkeypatch.setenv("UDJAT_DATA_SOURCE", "databricks")
    catalog = Catalog(ROOT)
    with patch.object(catalog, "_connect", side_effect=RuntimeError("401")) as connect:
        catalog.preload_all()
        assert catalog.read("museum") and catalog.read("artifact")
        assert catalog.people() and catalog.hotels()
        assert catalog.places("restaurant") and catalog.places("attraction")
        assert not catalog.prices()
        assert catalog.source == "bundled"
        connect.assert_called_once()
    assert isinstance(configured_store(), DatabricksStore)
    assert database_error_code(Exception("private: INSUFFICIENT_PERMISSIONS")) == "INSUFFICIENT_PERMISSIONS"


def test_recover_and_retain_last_good_catalog(monkeypatch):
    monkeypatch.setenv("UDJAT_DATA_SOURCE", "databricks")
    catalog = Catalog(ROOT)
    monkeypatch.setattr(catalog, "_connect", MagicMock())
    rows = {f"SELECT * FROM {identifier}": catalog._bundled_table(key)
            for key, identifier in catalog.tables.items()}

    def query(conn, sql):
        return rows.get(sql, [])

    monkeypatch.setattr(catalog, "_query_conn", query)
    link = f"SELECT * FROM {catalog.tables['museum_restaurant']}"
    full = rows.pop(link)
    catalog.preload_all()
    assert catalog.source == "mixed" and catalog.places("restaurant")
    rows[link] = full
    catalog.preload_all()
    assert catalog.source == "databricks"
    museums = catalog.read("museum")
    version = catalog.version
    rows[f"SELECT * FROM {catalog.tables['museum']}"] = []
    catalog.preload_all()
    assert catalog.source == "cached" and catalog.version == version
    assert catalog.read("museum") is museums and museums
