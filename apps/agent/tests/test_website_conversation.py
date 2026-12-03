"""Labelled routing checks; fixtures do not measure live Qwen quality."""
import unittest
from langchain_core.messages import AIMessage
from pjflim_agent.website_query import conversation_route
from pjflim_agent.website_agent import WebsiteAgent
from test_website import FakeGateway,ScriptedModel,fact,run,TITLE_ID,RUN_ID
OTHER="12345678-1234-4234-9234-123456789014"
CANDIDATES=[TITLE_ID,OTHER]
CASES=[]
def cases(messages,context,candidates,route,chosen):
    for message in messages:CASES.append((message,context,candidates,route,chosen))
cases(["Tìm phim Hitpig!","Tim phim Harry Potter","Tìm cho tôi phim Spider-Man","Tôi muốn xem Hitpig","Tôi muốn tìm Harry Potter","Có phim nào năm 2024?","Gợi ý phim hài","Đề xuất phim mới","Hitpig!","Điểm IMDb của Spider-Man"],TITLE_ID,[],"SEARCH",None)
cases(["Phim hài","Phim năm 2024","Tìm phim năm 2024"],None,CANDIDATES,"SEARCH",None)
cases(["Phim này là gì?","Phim đó sản xuất năm nào?","Bộ này có nội dung gì?","Bộ đó thuộc thể loại nào?","Phim đã chọn có diễn viên nào?","Đạo diễn là ai?","Nội dung"],TITLE_ID,[],"DETAILS",TITLE_ID)
cases(["Phim này có điểm IMDb bao nhiêu?","Review phim này","Đánh giá phim đó","Metacritic","Điểm số","Nhận xét bộ này"],TITLE_ID,[],"FEEDBACK",TITLE_ID)
cases(["Phim này có bao nhiêu tập?","Phim này có mấy mùa?","Thời lượng","Bao nhiêu tập?","Phim này dài bao nhiêu phút?"],TITLE_ID,[],"EPISODES",TITLE_ID)
cases(["Phim tương tự","Phim giống phim này","Gợi ý phim cùng thể loại","Tìm phim tương tự phim này"],TITLE_ID,[],"SIMILAR",TITLE_ID)
cases(["Phim này","Phim tương tự"],None,[],"CLARIFY",None)
cases(["Review phim này","Phim này","Phim tương tự"],None,CANDIDATES,"CLARIFY",None)
cases(["Phim thứ nhất","Phim đầu tiên"],None,CANDIDATES,"DETAILS",TITLE_ID)
cases(["Phim thứ hai","Phim số 2","Phim 2","Phim cuối cùng"],None,CANDIDATES,"DETAILS",OTHER)
cases(["Lựa chọn thứ hai có review?"],None,CANDIDATES,"FEEDBACK",OTHER)
cases(["Cái thứ hai có mấy tập?"],None,CANDIDATES,"EPISODES",OTHER)
cases(["Phim thứ ba","Phim số 9"],TITLE_ID,CANDIDATES,"CLARIFY",None)
cases(["Phim thứ hai","Phim cuối"],TITLE_ID,[],"CLARIFY",None)
cases(["Phim thứ hai tương tự"],TITLE_ID,CANDIDATES,"SIMILAR",OTHER)
cases(["Đổi chất lượng video thế nào?","Cách đăng nhập"],TITLE_ID,[],"SEARCH",None)
cases(["Phim thứ nhất có IMDb?"],None,CANDIDATES,"FEEDBACK",TITLE_ID)
cases(["Tìm phim 3 Idiots","Tôi muốn xem phim 2 Fast 2 Furious"],TITLE_ID,CANDIDATES,"SEARCH",None)
cases(["Phim thứ sáu","Phim số 0"],TITLE_ID,CANDIDATES,"CLARIFY",None)
class RouteTests(unittest.TestCase):
    def test_labelled_routing_benchmark(self):
        self.assertGreaterEqual(len(CASES),50)
        for message,context,candidates,route,chosen in CASES:
            with self.subTest(message=message):
                self.assertEqual(conversation_route(message,context,candidates),
                    {"route":route,"contextTitleId":chosen,"clarify":route=="CLARIFY"})
class ToolTests(unittest.TestCase):
    def test_ordinal_refetches_exact_id(self):
        g=FakeGateway([{"evidence":[fact(id=OTHER)]}])
        result=WebsiteAgent(g).run(run(message="Review phim thứ hai",candidateTitleIds=CANDIDATES))
        self.assertEqual(g.calls,[("get_title_feedback",{"titleId":OTHER})])
        self.assertEqual(result["selection"]["titleIds"],[OTHER])
    def test_ambiguous_reference_does_not_guess(self):
        g=FakeGateway([{"evidence":[fact()]},{"evidence":[fact(id=OTHER,tag="b")]}])
        result=WebsiteAgent(g).run(run(message="Phim này",candidateTitleIds=CANDIDATES))
        self.assertEqual(result["selection"]["kind"],"NEEDS_INPUT")
        self.assertEqual(result["selection"]["titleIds"],CANDIDATES)
        self.assertEqual([a["titleId"] for _,a in g.calls],CANDIDATES)
    def test_similarity_preserves_seed_and_filters(self):
        g=FakeGateway([{"evidence":[fact(id=OTHER)],"dependencies":[fact()]}])
        answer=WebsiteAgent(g).run(run(message="Phim tương tự",contextTitleId=TITLE_ID,filters={"year":2024,"country":"US"}))
        args=g.calls[0][1]
        self.assertEqual((args["similarTo"],args["year"],args["country"]),(TITLE_ID,2024,"US"))
        self.assertNotIn(TITLE_ID,answer["selection"]["titleIds"])
    def test_similarity_no_matches(self):
        g=FakeGateway([{"evidence":[],"dependencies":[fact()]}])
        answer=WebsiteAgent(g).run(run(message="Phim tương tự",contextTitleId=TITLE_ID))
        self.assertEqual(answer["selection"]["kind"],"EMPTY")
    def test_duplicate_names_need_input(self):
        g=FakeGateway([{"evidence":[fact(),fact(id=OTHER,tag="b")],"ambiguous":True}])
        self.assertEqual(WebsiteAgent(g).run(run(message="Tìm phim Alpha"))["selection"]["kind"],"NEEDS_INPUT")
    def test_new_search_drops_old_context(self):
        g=FakeGateway([{"evidence":[fact(id=OTHER)]}])
        WebsiteAgent(g).run(run(message="Tìm phim Hitpig",contextTitleId=TITLE_ID))
        self.assertEqual(g.calls[0][0],"search_catalog")
        self.assertEqual(g.calls[0][1]["query"],"hitpig")
    def test_watchable_qualifier_cannot_be_removed(self):
        g=FakeGateway([{"evidence":[]}])
        model=ScriptedModel([
          AIMessage(content="",tool_calls=[{"name":"search_catalog","id":"a","args":{"query":"","playableOnly":False}}]),
          AIMessage(content="",tool_calls=[{"name":"finish_answer","id":"b","args":{"kind":"EMPTY","titleIds":[],"helpIds":[],"episodeIds":[],"evidenceIds":[]}}])])
        WebsiteAgent(g,"OLLAMA",model).run(run(message="Chỉ tìm phim Hitpig đang xem được"))
        self.assertTrue(g.calls[0][1]["playableOnly"])
    def test_candidate_ids_validated_and_bounded(self):
        for candidates in ([TITLE_ID]*6,["https://bad.test"],["invalid"]):
            with self.subTest(candidates=candidates),self.assertRaises(Exception):
                WebsiteAgent(FakeGateway([])).run(run(candidateTitleIds=candidates))
    def test_contextual_qwen_still_selects(self):
        g=FakeGateway([{"evidence":[fact(id=OTHER)]}])
        model=ScriptedModel([AIMessage(content="",tool_calls=[{"name":"finish_answer","id":"b","args":{"kind":"FOUND","titleIds":[OTHER],"helpIds":[],"episodeIds":[],"evidenceIds":["ev-"+"a"*32]}}])])
        result=WebsiteAgent(g,"OLLAMA",model).run(run(message="Phim thứ hai",candidateTitleIds=CANDIDATES))
        self.assertEqual(result["engine"],"OLLAMA")
        self.assertEqual(model.responses,[])
        self.assertEqual(g.calls,[("get_title_details",{"titleId":OTHER})])

    def test_clarification_cannot_be_overridden_by_model(self):
        from pjflim_agent.website_agent import WebsiteError
        g=FakeGateway([{"evidence":[fact()]},{"evidence":[fact(id=OTHER,tag="b")]}])
        model=ScriptedModel([AIMessage(content="",tool_calls=[{"name":"finish_answer","id":"b","args":{"kind":"FOUND","titleIds":[OTHER],"helpIds":[],"episodeIds":[],"evidenceIds":["ev-"+"b"*32]}}])])
        with self.assertRaisesRegex(WebsiteError,"AGENT_ANSWER_INVALID"):
            WebsiteAgent(g,"OLLAMA",model).run(run(message="Phim này",candidateTitleIds=CANDIDATES))
    def test_browse_prepares_only_clear_requests(self):
        from pjflim_agent.website_query import browse_search
        self.assertEqual(browse_search("Liệt kê các phim trong kho, tối đa 5 phim.",{"year":2026},5),{"query":"","limit":5,"year":2026})
        self.assertEqual(browse_search("Có phim bộ nào năm 2024?",{},3),None)
        self.assertIsNone(browse_search("Có phim nào tên Hitpig không?",{},5))
        self.assertIsNone(browse_search("Có phim nào hành động?",{},5))
        self.assertEqual(browse_search("Danh sách phim năm 2024",{"year":2025},5)["year"],2025)

    def test_prepared_feedback_cannot_omit_title_proof(self):
        from pjflim_agent.website_agent import WebsiteError
        g=FakeGateway([{"evidence":[fact(),fact("FEEDBACK",TITLE_ID,"b")]}])
        model=ScriptedModel([AIMessage(content="",tool_calls=[{"name":"finish_answer","id":"b","args":{"kind":"FOUND","titleIds":[TITLE_ID],"helpIds":[],"episodeIds":[],"evidenceIds":["ev-"+"b"*32]}}])])
        with self.assertRaisesRegex(WebsiteError,"AGENT_ANSWER_INVALID"):
            WebsiteAgent(g,"OLLAMA",model).run(run(message="Review phim này",contextTitleId=TITLE_ID))
    def test_unambiguous_browse_cannot_request_more_input(self):
        from pjflim_agent.website_agent import WebsiteError
        g=FakeGateway([{"evidence":[fact()]}])
        model=ScriptedModel([AIMessage(content="",tool_calls=[{"name":"finish_answer","id":"b","args":{"kind":"NEEDS_INPUT","titleIds":[TITLE_ID],"helpIds":[],"episodeIds":[],"evidenceIds":["ev-"+"a"*32]}}])])
        with self.assertRaisesRegex(WebsiteError,"AGENT_ANSWER_INVALID"):
            WebsiteAgent(g,"OLLAMA",model).run(run(message="Liệt kê các phim trong kho"))

    def test_explicit_name_prepares_current_read(self):
        from pjflim_agent.website_query import named_search
        self.assertEqual(named_search("Tìm phim Harry Potter",{},5),{"query":"harry potter","limit":5})
        self.assertEqual(named_search("Tìm phim 1917",{},5)["query"],"1917")
        self.assertNotIn("year",named_search("Tìm phim 1917",{},5))
        self.assertEqual(named_search("Tìm phim Harry Potter năm 2002",{"country":"GB"},5),{"query":"harry potter","limit":5,"year":2002,"country":"GB"})
        self.assertEqual(named_search("Tìm phim bộ Alpha năm 2024",{"year":2025},2),{"query":"alpha","limit":2,"kind":"SERIES","year":2025})
        self.assertIsNone(named_search("Tìm phim Alpha và review",{},5))
    def test_qwen_explicit_name_still_runs_model(self):
        g=FakeGateway([{"evidence":[fact()]}])
        model=ScriptedModel([AIMessage(content="",tool_calls=[{"name":"finish_answer","id":"b","args":{"kind":"FOUND","titleIds":[TITLE_ID],"helpIds":[],"episodeIds":[],"evidenceIds":["ev-"+"a"*32]}}])])
        self.assertEqual(WebsiteAgent(g,"OLLAMA",model).run(run(message="Tìm phim Harry Potter"))["engine"],"OLLAMA")
        self.assertEqual(g.calls[0][1]["query"],"harry potter")
        self.assertEqual(model.responses,[])

    def test_model_cannot_invent_playable_filter(self):
        g=FakeGateway([{"evidence":[fact()]}])
        model=ScriptedModel([
          AIMessage(content="",tool_calls=[{"name":"search_catalog","id":"a","args":{"query":"Harry Potter","playableOnly":True}}]),
          AIMessage(content="",tool_calls=[{"name":"finish_answer","id":"b","args":{"kind":"FOUND","titleIds":[TITLE_ID],"helpIds":[],"episodeIds":[],"evidenceIds":["ev-"+"a"*32]}}])])
        WebsiteAgent(g,"OLLAMA",model).run(run(message="Harry Potter có trong kho?"))
        self.assertFalse(g.calls[0][1]["playableOnly"])

    def test_playable_override_keeps_strict_type_validation(self):
        import time
        from pydantic import ValidationError
        g=FakeGateway([])
        agent=WebsiteAgent(g);agent.started=time.monotonic()
        with self.assertRaises(ValidationError):
            agent.call("search_catalog",{"query":"","playableOnly":"true"})
        self.assertEqual(g.calls,[])

    def test_tool_validation_repair_explains_literal_without_raw_input(self):
        class RecordingModel(ScriptedModel):
            def invoke(self,messages):
                self.observed=getattr(self,"observed",[])+list(messages)
                return super().invoke(messages)
        g=FakeGateway([{"evidence":[fact()]}])
        model=RecordingModel([
          AIMessage(content="",tool_calls=[{"name":"search_catalog","id":"a","args":{"query":"Harry Potter","kind":"movie"}}]),
          AIMessage(content="",tool_calls=[{"name":"search_catalog","id":"b","args":{"query":"Harry Potter","kind":"MOVIE"}}]),
          AIMessage(content="",tool_calls=[{"name":"finish_answer","id":"c","args":{"kind":"FOUND","titleIds":[TITLE_ID],"helpIds":[],"episodeIds":[],"evidenceIds":["ev-"+"a"*32]}}])])
        answer=WebsiteAgent(g,"OLLAMA",model).run(run(message="Harry Potter"))
        self.assertEqual(answer["engine"],"OLLAMA")
        self.assertEqual(g.calls[0][1]["kind"],"MOVIE")
        errors=[m.content for m in model.observed if getattr(m,"type","")=="tool" and "fieldErrors" in str(m.content)]
        self.assertTrue(errors)
        self.assertIn("MOVIE",errors[0]);self.assertNotIn('"input"',errors[0]);self.assertNotIn('"ctx"',errors[0])
