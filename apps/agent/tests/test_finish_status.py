"""A redundant model status is optional; grounding remains mandatory."""
from datetime import timedelta
import json
import httpx
from pydantic import ValidationError
from langchain_ollama import ChatOllama
from test_agent import Fixture, FakeModel, encode
from test_tool_arguments import call, observations
from pjflim_agent.agent import FinishArgs, MovieAgent
from pjflim_agent.retrieval import HybridSearch


class FinishStatusChecks(Fixture):
    def agent(self, model):
        return MovieAgent(self.catalog, HybridSearch(self.catalog, encode=encode), model)

    def test_missing_status_finishes_from_current_run_evidence(self):
        def behavior(n, messages):
            if n == 1:
                return call("search_catalog", {"query": "phim", "limit": 1})
            row = observations(messages)[-1]["data"][0]
            return call("finish_answer", {"picks": [
                {"title_id": row["title_id"], "evidence_ids": [row["evidence"][0]["id"]]}]})
        result = self.agent(FakeModel(behavior)).ask("Tìm phim")
        self.assertEqual(result["status"], "FOUND")
        self.assertEqual(result["tool_calls"], 2)
        self.assertTrue(result["cards"][0]["evidence"])
        self.assertEqual([s["status"] for s in result["steps"]], ["OK", "OK"])

    def test_missing_status_and_empty_search_returns_empty(self):
        def behavior(n, messages):
            if n == 1:
                return call("search_catalog", {"query": "phim", "year": 2000})
            self.assertEqual(observations(messages)[-1]["data"], [])
            return call("finish_answer", {"picks": []})
        result = self.agent(FakeModel(behavior)).ask("Tìm phim năm 2000")
        self.assertEqual(result["status"], "EMPTY")
        self.assertEqual(result["cards"], [])

    def test_explicit_null_status_is_derived(self):
        agent = self.agent(FakeModel(lambda n, m: call("finish_answer", {"status": None, "picks": []})))
        self.assertEqual(agent.ask("Tìm phim")["status"], "EMPTY")

    def test_explicit_conflicting_status_stays_invalid(self):
        agent = self.agent(FakeModel(lambda n, m: call("finish_answer", {"status": "FOUND", "picks": []})))
        self.code("ANSWER_SCHEMA_INVALID", lambda: agent.ask("Tìm phim"))

    def test_conflicting_empty_status_with_valid_pick_stays_invalid(self):
        agent = self.agent(FakeModel(lambda n, m: call("finish_answer", {"picks": []})))
        row = agent._title("demo-bep-nho")
        args = FinishArgs(status="EMPTY", picks=[
            {"title_id": row["title_id"], "evidence_ids": [row["evidence"][0]["id"]]}])
        self.code("ANSWER_SCHEMA_INVALID", lambda: agent._finish(args, 1))

    def test_optional_status_does_not_relax_other_schema_fields(self):
        invalid = [
            {}, {"picks": None}, {"picks": [], "status": "found"},
            {"picks": [], "unexpected": True},
            {"picks": [{"title_id": "demo-bep-nho", "evidence_ids": []}]},
            {"picks": [{"title_id": "demo-bep-nho", "evidence_ids": ["ev"]}]*6},
        ]
        for args in invalid:
            with self.subTest(args=args), self.assertRaises(ValidationError):
                FinishArgs.model_validate(args)

    def test_omitted_status_rejects_forged_and_cross_title_evidence(self):
        agent = self.agent(FakeModel(lambda n, m: call("finish_answer", {"picks": []})))
        row = agent._title("demo-bep-nho")
        for title_id, evidence_id in [
            (row["title_id"], "forged"),
            ("demo-hai-dang", row["evidence"][0]["id"]),
        ]:
            with self.subTest(title_id=title_id):
                self.code("ANSWER_EVIDENCE_INVALID", lambda: agent._finish(
                    FinishArgs(picks=[{"title_id": title_id, "evidence_ids": [evidence_id]}]), 1))

    def test_omitted_status_rejects_unknown_title(self):
        agent = self.agent(FakeModel(lambda n, m: call("finish_answer", {"picks": []})))
        self.code("TITLE_NOT_IN_SNAPSHOT", lambda: agent._finish(
            FinishArgs(picks=[{"title_id": "unknown-title", "evidence_ids": ["forged"]}]), 1))

    def test_omitted_status_rechecks_snapshot_expiry(self):
        agent = self.agent(FakeModel(lambda n, m: call("finish_answer", {"picks": []})))
        self.clock += timedelta(hours=25)
        self.code("SNAPSHOT_EXPIRED", lambda: agent._finish(FinishArgs(picks=[]), 1))

    def test_chatollama_adapter_accepts_grounded_finish_without_status(self):
        requests = []
        def respond(request):
            body = json.loads(request.content)
            requests.append(body)
            if len(requests) == 1:
                schema = next(t["function"]["parameters"] for t in body["tools"]
                              if t["function"]["name"] == "finish_answer")
                self.assertNotIn("status", schema.get("required", []))
                self.assertIn("picks", schema["required"])
                name, args = "search_catalog", {"query": "phim", "limit": 1}
            else:
                previous = next(m for m in reversed(body["messages"]) if m["role"] == "tool")
                row = json.loads(previous["content"])["data"][0]
                name, args = "finish_answer", {"picks": [
                    {"title_id": row["title_id"], "evidence_ids": [row["evidence"][0]["id"]]}]}
            payload = {"model": "qwen2.5:7b", "created_at": "2026-12-02T00:00:00Z",
                       "message": {"role": "assistant", "content": "", "tool_calls": [
                           {"function": {"name": name, "arguments": args}}]},
                       "done": True, "done_reason": "stop", "eval_count": 1, "prompt_eval_count": 1}
            return httpx.Response(200, content=(json.dumps(payload)+"\n").encode(),
                                  headers={"Content-Type": "application/x-ndjson"})
        model = ChatOllama(model="qwen2.5:7b", base_url="http://127.0.0.1:11434",
                          client_kwargs={"transport": httpx.MockTransport(respond), "trust_env": False})
        result = self.agent(model).ask("Tìm phim")
        self.assertEqual(result["status"], "FOUND")
        self.assertEqual(result["tool_calls"], 2)
        self.assertEqual(len(requests), 2)
