"""Data-integrity tests for evidence validation and schema mapping (no API calls)."""
import tempfile
import unittest
import json
import hashlib
from types import SimpleNamespace
from unittest.mock import Mock
from pathlib import Path

from pydantic import ValidationError

from udjat.ingestion import (Evidence, Fact, FactBatch, Pipeline, VERSION, parameterize,
                             read_csv, response_urls, validate_fact, write_csv, write_json)


class ExtractionTests(unittest.TestCase):
    def test_unsupported_and_inapplicable_claims_are_removed(self):
        page = {'Subject': 'Example ruler', 'About': 'Example ruler was a queen. She ruled circa 1200 BCE.',
                'source_url': 'https://en.wikipedia.org/wiki/Example_ruler'}
        fact = Fact(Subject=page['Subject'], type=1, role='Queen', date_of_birth='1250 BCE', material='Gold',
                    evidence=[Evidence(field='type', quote='was a queen.', source_url=page['source_url']),
                              Evidence(field='role', quote='was a queen.', source_url=page['source_url']),
                              Evidence(field='date_of_birth', quote='Born in 1250 BCE', source_url=page['source_url']),
                              Evidence(field='material', quote='was a queen.', source_url=page['source_url'])])
        row, evidence = validate_fact(fact, page)
        self.assertEqual(row['role'], 'Queen')
        self.assertIsNone(row['date_of_birth'])
        self.assertIsNone(row['material'])
        self.assertEqual(len(evidence), 2)

    def test_classification_requires_evidence(self):
        with self.assertRaises(ValueError):
            validate_fact(Fact(Subject='X', type=0), {'About': 'X', 'source_url': 'https://example.org'})
        with self.assertRaises(ValidationError):
            Fact(Subject='X', type=2)

    def test_enrichment_fills_only_nulls_with_provider_citations(self):
        pipeline = object.__new__(Pipeline)
        pipeline.search_enabled = True
        def ask(*args, **kwargs):
            return FactBatch(facts=[Fact(Subject='X', type=1, role='Wrong replacement',
                                        dynasty='18th Dynasty', date_of_birth='1500 BCE', evidence=[
                Evidence(field='role', quote='new role', source_url='https://museum.example/catalogue'),
                Evidence(field='dynasty', quote='18th Dynasty', source_url='https://museum.example/catalogue'),
                Evidence(field='date_of_birth', quote='1500 BCE', source_url='https://invented.example')])]), {
                'citations': ['https://museum.example/catalogue']}
        pipeline.ask = ask
        rows, ev = pipeline.enrich([{'Subject': 'X', 'type': 1, 'role': 'Queen'}], Path('.'), 0)
        self.assertEqual(rows[0]['role'], 'Queen')
        self.assertEqual(rows[0]['dynasty'], '18th Dynasty')
        self.assertIsNone(rows[0].get('date_of_birth'))
        self.assertEqual(len(ev), 1)

    def test_csv_roundtrip_preserves_raw_unicode_and_newlines(self):
        rows = [{'Subject': 'A, B', 'About': 'First line\n\"Quoted\" text — مصر'}]
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'raw.csv'
            write_csv(path, rows, ['Subject', 'About'])
            self.assertEqual(read_csv(path), rows)

    def test_dates_remain_text_and_artifacts_have_descriptions(self):
        row = parameterize({'Subject': 'Stela', 'type': 0, 'creation_date_text': 'c. 1200–1180 BCE',
                            'about_override': 'An inscribed stela.'})
        self.assertEqual(row['creation_date_text'], 'c. 1200–1180 BCE')
        self.assertEqual(row['about'], 'An inscribed stela.')
        self.assertEqual(len(row), 13)

    def test_output_text_is_not_treated_as_provider_citation(self):
        urls = response_urls({'text': 'https://invented.example', 'annotations': [{'url': 'https://museum.example'}]})
        self.assertEqual(urls, {'https://museum.example'})

    def test_incomplete_cached_batch_is_replaced_on_resume(self):
        pipeline = object.__new__(Pipeline)
        pipeline.model = 'test-model'
        prompt = 'Extract A and B'
        complete = {'facts': [{'Subject': 'A', 'type': 1}, {'Subject': 'B', 'type': 0}]}
        response = SimpleNamespace(output_text=json.dumps(complete), model_dump=lambda **kw: {})
        create = Mock(return_value=response)
        pipeline.client = SimpleNamespace(interactions=SimpleNamespace(create=create))
        with tempfile.TemporaryDirectory() as directory:
            cache = Path(directory) / 'response.json'
            write_json(cache, {'fingerprint': hashlib.sha256((VERSION + pipeline.model + prompt + 'False').encode()).hexdigest(),
                               'parsed': {'facts': [{'Subject': 'A', 'type': 1}]}})
            parsed, _ = pipeline.ask(prompt, FactBatch, cache, expected_subjects=['A', 'B'])
            self.assertEqual([f.Subject for f in parsed.facts], ['A', 'B'])
            self.assertEqual(create.call_count, 1)
            pipeline.ask(prompt, FactBatch, cache, expected_subjects=['A', 'B'])
            self.assertEqual(create.call_count, 1)


if __name__ == '__main__':
    unittest.main()
