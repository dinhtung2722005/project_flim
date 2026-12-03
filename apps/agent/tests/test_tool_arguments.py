"""Bounded correction of malformed model arguments; validation/evidence stay strict."""
import json
from unittest.mock import Mock
import httpx
from langchain_core.messages import AIMessage, ToolMessage
from langchain_ollama import ChatOllama
from test_agent import Fixture, FakeModel, encode
from pjflim_agent.agent import MovieAgent
from pjflim_agent.catalog import AgentError
from pjflim_agent.retrieval import HybridSearch


def call(name, args, identity="call"):
    return AIMessage(content="", tool_calls=[{"id": identity, "name": name, "args": args}])


def observations(messages):
    return [json.loads(m.content) for m in messages if isinstance(m, ToolMessage)]


def finish(messages):
    row = observations(messages)[-1]["data"][0]
    return call("finish_answer", {"status": "FOUND", "picks": [
        {"title_id": row["title_id"], "evidence_ids": [row["evidence"][0]["id"]]}]})


class ArgumentRepairChecks(Fixture):
    def agent(self, model, retrieval=None):
        return MovieAgent(self.catalog, retrieval or HybridSearch(self.catalog, encode=encode), model)

    def recover(self, bad, field, kind):
        def behavior(n, messages):
            if n == 1:
                return call("search_catalog", bad)
            if n == 2:
                feedback = observations(messages)[-1]
                self.assertEqual(feedback["error"], "TOOL_ARGUMENTS_INVALID")
                self.assertIn({"field": field, "type": kind}, feedback["field_errors"])
                self.assertIn("properties", feedback["expected_schema"])
                self.assertNotIn("input", json.dumps(feedback["field_errors"]))
                return call("search_catalog", {"query": "khoa học viễn tưởng", "limit": 1})
            return finish(messages)
        agent = self.agent(FakeModel(behavior))
        result = agent.ask("Tìm phim khoa học viễn tưởng")
        self.assertEqual(result["status"], "FOUND")
        self.assertTrue(result["cards"][0]["evidence"])
        self.assertEqual(result["tool_calls"], 3)
        self.assertEqual(result["steps"][0]["field_errors"], [{"field": field, "type": kind}])
        return agent

    def test_integer_string_is_rejected_then_model_can_correct(self):
        self.recover({"query": "phim", "limit": "3"}, "limit", "int_type")

    def test_null_limit_is_not_silently_defaulted(self):
        self.recover({"query": "phim", "limit": None}, "limit", "int_type")

    def test_genre_array_must_be_corrected_to_schema(self):
        self.recover({"query": "phim", "genre": ["Gia đình"]}, "genre", "string_type")

    def test_year_string_stays_invalid(self):
        self.recover({"query": "phim", "year": "2025"}, "year", "int_type")

    def test_lowercase_kind_stays_invalid(self):
        self.recover({"query": "phim", "kind": "series"}, "kind", "literal_error")

    def test_unexpected_fields_do_not_echo_names_or_values(self):
        agent = self.recover({"query": "phim", "PRIVATE_KEY_FIELD": "PRIVATE_VALUE_FIXTURE"},
                             "<extra>", "extra_forbidden")
        self.assertNotIn("PRIVATE_KEY_FIELD", json.dumps(agent.steps))
        self.assertNotIn("PRIVATE_VALUE_FIXTURE", json.dumps(agent.steps))

    def test_two_bad_parallel_calls_receive_one_correction_round(self):
        def behavior(n, messages):
            if n == 1:
                return AIMessage(content="", tool_calls=[
                    {"id": "a", "name": "search_catalog", "args": {"query": "phim", "limit": "1"}},
                    {"id": "b", "name": "search_catalog", "args": {"query": "phim", "year": "2025"}}])
            if n == 2:
                self.assertEqual(len(observations(messages)), 2)
                return call("search_catalog", {"query": "phim"})
            return finish(messages)
        result = self.agent(FakeModel(behavior)).ask("Tìm phim")
        self.assertEqual(result["tool_calls"], 4)
        self.assertTrue(result["cards"])

    def test_persistent_bad_args_stop_without_retrieval(self):
        retrieval = Mock()
        model = FakeModel(lambda n, m: call("search_catalog", {"query": "phim", "limit": "3"}, str(n)))
        agent = self.agent(model, retrieval)
        self.code("TOOL_ARGUMENTS_INVALID", lambda: agent.ask("Tìm phim"))
        self.assertEqual(model.n, 2)
        retrieval.search.assert_not_called()

    def test_seven_bad_calls_still_fail_tool_budget(self):
        model = FakeModel(lambda n, m: AIMessage(content="", tool_calls=[
            {"id": str(i), "name": "search_catalog", "args": {"query": "phim", "limit": "3"}}
            for i in range(7)]))
        self.code("AGENT_TOOL_BUDGET_EXCEEDED", lambda: self.agent(model).ask("Tìm phim"))

    def test_retrieval_bug_is_not_reported_as_argument_error(self):
        retrieval = Mock()
        retrieval.search.side_effect = TypeError("PRIVATE_EXECUTION_DETAIL")
        agent = self.agent(FakeModel(lambda n, m: call("search_catalog", {"query": "phim"})), retrieval)
        self.code("TOOL_EXECUTION_FAILED", lambda: agent.ask("Tìm phim"))
        self.assertEqual(agent.steps, [{"tool": "search_catalog", "status": "TOOL_EXECUTION_FAILED"}])
        self.assertNotIn("PRIVATE_EXECUTION_DETAIL", json.dumps(agent.steps))

    def test_tool_contract_still_rejects_forged_evidence_after_repair(self):
        def behavior(n, messages):
            if n == 1:
                return call("search_catalog", {"query": "phim", "limit": "3"})
            if n == 2:
                return call("search_catalog", {"query": "phim"})
            return call("finish_answer", {"status": "FOUND", "picks": [
                {"title_id": "demo-bep-nho", "evidence_ids": ["forged-evidence"]}]})
        self.code("ANSWER_EVIDENCE_INVALID", lambda: self.agent(FakeModel(behavior)).ask("Tìm phim"))

    def test_real_chatollama_adapter_receives_schema_feedback(self):
        requests = []
        def respond(request):
            body = json.loads(request.content)
            requests.append(body)
            if len(requests) == 1:
                name, args = "search_catalog", {"query": "phim", "limit": "3"}
            elif len(requests) == 2:
                previous = next(m for m in reversed(body["messages"]) if m["role"] == "tool")
                error = json.loads(previous["content"])
                self.assertEqual(error["field_errors"], [{"field": "limit", "type": "int_type"}])
                self.assertEqual(error["expected_schema"]["properties"]["limit"]["type"], "integer")
                name, args = "search_catalog", {"query": "phim", "limit": 1}
            else:
                previous = next(m for m in reversed(body["messages"]) if m["role"] == "tool")
                row = json.loads(previous["content"])["data"][0]
                name, args = "finish_answer", {"status": "FOUND", "picks": [
                    {"title_id": row["title_id"], "evidence_ids": [row["evidence"][0]["id"]]}]}
            payload = {"model": "qwen2.5:7b", "created_at": "2026-12-02T00:00:00Z",
                       "message": {"role": "assistant", "content": "", "tool_calls": [
                           {"function": {"name": name, "arguments": args}}]},
                       "done": True, "done_reason": "stop", "eval_count": 1, "prompt_eval_count": 1}
            return httpx.Response(200, content=(json.dumps(payload) + "\n").encode(),
                                  headers={"Content-Type": "application/x-ndjson"})
        model = ChatOllama(model="qwen2.5:7b", base_url="http://127.0.0.1:11434",
                          client_kwargs={"transport": httpx.MockTransport(respond), "trust_env": False})
        result = self.agent(model).ask("Tìm phim")
        self.assertEqual(result["tool_calls"], 3)
        self.assertEqual(len(requests), 3)
        self.assertTrue(result["cards"][0]["evidence"])
