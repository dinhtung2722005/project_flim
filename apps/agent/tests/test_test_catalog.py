"""User-supplied test metadata must not claim to be a public website catalog."""
from uuid import uuid4
from test_agent import Fixture, FakeModel, encode
from pjflim_agent.agent import MovieAgent
from pjflim_agent.retrieval import HybridSearch
from pjflim_agent.notebook_ui import answer_html


class TestCatalogChecks(Fixture):
    def as_test_catalog(self):
        def change(raw):
            raw["source"], raw["demo"] = "pj-flim-test-catalog", False
            for title in raw["titles"]:
                title["id"] = str(uuid4())
        return self.rewrite(change)

    def test_accepts_test_source_with_uuid_ids(self):
        catalog = self.as_test_catalog()
        self.assertEqual(catalog.snapshot.source, "pj-flim-test-catalog")
        self.assertFalse(catalog.snapshot.demo)
        self.assertEqual(len(catalog.by_id), 4)

    def test_test_source_cannot_use_synthetic_demo_ids(self):
        self.code("SNAPSHOT_SCHEMA_INVALID", lambda: self.rewrite(
            lambda r: r.update(source="pj-flim-test-catalog", demo=False)))

    def test_test_source_cannot_claim_synthetic_demo(self):
        self.code("SNAPSHOT_SCHEMA_INVALID", lambda: self.rewrite(
            lambda r: r.update(source="pj-flim-test-catalog")))

    def test_unknown_source_remains_rejected(self):
        self.code("SNAPSHOT_SCHEMA_INVALID", lambda: self.rewrite(
            lambda r: r.update(source="unapproved-source")))

    def test_test_catalog_cards_have_evidence_but_no_public_link(self):
        catalog = self.as_test_catalog()
        search = HybridSearch(catalog, encode=encode)
        result = MovieAgent(catalog, search, FakeModel()).ask("Tìm phim")
        self.assertTrue(result["test_catalog"])
        self.assertEqual(result["catalog_source"], "pj-flim-test-catalog")
        self.assertTrue(result["cards"])
        for card in result["cards"]:
            self.assertIsNone(card["catalog_path"])
            self.assertFalse(card["live_checked"])
            self.assertTrue(card["evidence"])
            self.assertTrue(all(f["source"]["catalog_source"] == "pj-flim-test-catalog" for f in card["evidence"]))

    def test_public_catalog_still_has_public_links(self):
        catalog = self.real()
        result = MovieAgent(catalog, HybridSearch(catalog, encode=encode),
                            FakeModel()).ask("Tìm phim")
        self.assertFalse(result["test_catalog"])
        self.assertTrue(all(c["catalog_path"] == "/titles/"+c["title_id"] for c in result["cards"]))

    def test_ui_labels_test_source(self):
        html = answer_html({"answer": "Kết quả", "test_catalog": True, "demo": False, "cards": []})
        self.assertIn("Catalog test", html)
        self.assertNotIn("phim giả", html)
