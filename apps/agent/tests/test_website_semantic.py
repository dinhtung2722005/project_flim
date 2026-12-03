import unittest
import numpy as np
from pjflim_agent.website_semantic import SemanticRanker
ID="00000000-0000-4000-8000-000000000001"
class SemanticTests(unittest.TestCase):
    def encoder(self,texts):
        self.calls.extend(texts)
        return [np.ones(384,dtype="float32") for _ in texts]
    def setUp(self):self.calls=[]
    def test_prefixes_cache_and_revision_of_text(self):
        ranker=SemanticRanker(self.encoder)
        value={"query":"phim thử","documents":[{"id":ID,"text":"Dữ liệu công khai A"}],"limit":1}
        first=ranker.rank(value);second=ranker.rank(value)
        self.assertEqual(first["documentCacheHits"],0);self.assertEqual(second["documentCacheHits"],1)
        self.assertTrue(self.calls[0].startswith("passage: "));self.assertTrue(self.calls[1].startswith("query: "))
        value["documents"][0]["text"]="Dữ liệu công khai B"
        self.assertEqual(ranker.rank(value)["documentCacheHits"],0)
        self.assertEqual(len(ranker.cache),2)
    def test_bounded_cache_and_empty_catalog(self):
        ranker=SemanticRanker(self.encoder,capacity=1)
        docs=[{"id":ID,"text":"A"},{"id":"00000000-0000-4000-8000-000000000002","text":"B"}]
        self.assertEqual(len(ranker.rank({"query":"phim","documents":docs,"limit":2})["ranking"]),2)
        self.assertEqual(len(ranker.cache),1)
        self.assertEqual(ranker.rank({"query":"phim","documents":[],"limit":1})["ranking"],[])
    def test_bad_input_denied_before_encode(self):
        ranker=SemanticRanker(self.encoder)
        good={"query":"phim","documents":[{"id":ID,"text":"A"}],"limit":1}
        for patch in [{"limit":True},{"limit":81},{"query":""},{"documents":[{"id":"http://bad.test","text":"A"}]},{"documents":[{"id":ID,"text":"A","url":"https://bad.test"}]},{"documents":[good["documents"][0]]*2}]:
            with self.subTest(patch=patch),self.assertRaises(ValueError):ranker.rank({**good,**patch})
        self.assertEqual(self.calls,[])
    def test_nonfinite_vectors_denied(self):
        ranker=SemanticRanker(lambda texts:[np.full(384,np.nan) for _ in texts])
        with self.assertRaises(ValueError):ranker.rank({"query":"phim","documents":[{"id":ID,"text":"A"}],"limit":1})
