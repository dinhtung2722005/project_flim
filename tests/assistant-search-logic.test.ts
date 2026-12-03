import assert from "node:assert/strict";
import { searchPlan } from "../packages/assistant/src/intent";
import {
  editDistance,
  lexicalMatches,
  fuseSearch,
} from "../packages/assistant/src/search";
import { SemanticClient } from "../packages/assistant/src/semantic";
const id = "00000000-0000-4000-8000-000000000001",
  other = "00000000-0000-4000-8000-000000000002";
const genres = [
  { slug: "comedy", name: "Hài" },
  { slug: "horror", name: "Kinh dị" },
];
async function main() {
  let checks = 0;
  const eq = (a: unknown, b: unknown) => {
    assert.deepEqual(a, b);
    checks++;
  };
  const previous = {
    query: "du hanh thoi gian",
    filters: { country: "KR", genres: ["comedy"], yearFrom: 2021 },
  };
  const refinement = searchPlan(
    "Chỉ lấy phim đang xem được",
    {},
    previous,
    genres,
    id,
  )!;
  eq(refinement.intent, "SEARCH");
  eq(refinement.query, previous.query);
  eq(refinement.filters.playableOnly, true);
  eq(refinement.filters.yearFrom, 2021);
  const change = searchPlan(
    "Giữ thể loại nhưng đổi năm 2024",
    {},
    previous,
    genres,
    id,
  )!;
  eq(change.filters.year, 2024);
  eq(change.filters.yearFrom, undefined);
  eq(change.filters.genres, ["comedy"]);
  const remove = searchPlan("Bỏ phim này", {}, previous, genres, id)!;
  eq(remove.filters.excludeTitleIds, [id]);
  const ordinal = searchPlan(
    "Review phim thứ hai",
    {},
    undefined,
    genres,
    null,
    [id, other],
  )!;
  eq(ordinal.titleId, other);
  eq(ordinal.intent, "FEEDBACK");
  eq(
    searchPlan("Phim này", {}, undefined, genres, null, [id, other])!.intent,
    "CLARIFY",
  );
  eq(searchPlan("Tìm phim 1917", {}, undefined, genres)!.query, "1917");
  eq(searchPlan('Tìm phim "Hài"', {}, undefined, genres)!.query, "hai");
  eq(
    searchPlan("Làm sao lưu phim yêu thích?", {}, undefined, genres)!.intent,
    "HELP",
  );
  eq(
    searchPlan("Tìm phim từ 2025 đến 2020", {}, undefined, genres)!.intent,
    "CLARIFY",
  );
  for (const [message, topic] of [
    ["hi", "greeting"],
    ["HI!", "greeting"],
    ["hello", "greeting"],
    ["Xin chào bạn!", "greeting"],
    ["chào trợ lý nhé", "greeting"],
    ["alo", "greeting"],
    ["Cảm ơn bạn!", "thanks"],
    ["ok cảm ơn", "thanks"],
    ["thanks", "thanks"],
    ["Tạm biệt", "goodbye"],
    ["Bye bye!", "goodbye"],
    ["Hẹn gặp lại", "goodbye"],
    ["Bạn là ai?", "capabilities"],
    ["Bạn có thể làm gì?", "capabilities"],
    ["Bạn giúp được gì?", "capabilities"],
    ["Who are you?", "capabilities"],
  ]) {
    for (const filters of [{}, previous.filters]) {
      const social = searchPlan(message, filters, previous, genres, id, [
        id,
        other,
      ])!;
      eq(social.intent, "HELP");
      eq(social.query, "chat-" + topic);
      eq(social.conversational, true);
      eq(social.filters, filters);
    }
  }
  for (const [message, query] of [
    ["Tìm phim Hello", "hello"],
    ['Tìm phim "Hi"', "hi"],
    ["Hello Kitty", ""],
    ["Hi, tìm phim Hitpig", "hitpig"],
    ["Xin chào bạn, tìm phim 1917", "1917"],
    ["Cảm ơn, tìm phim Harry Potter", "harry potter"],
  ]) {
    const plan = searchPlan(message, {}, undefined, genres);
    eq(plan?.conversational, undefined);
    if (query) {
      eq(plan?.intent, "SEARCH");
      eq(plan?.query, query);
    } else eq(plan, null);
  }
  eq(
    searchPlan("Xin chào, chỉ lấy phim đang xem được", {}, previous, genres)!
      .query,
    previous.query,
  );
  eq(
    searchPlan("Xin chào, chỉ lấy phim đang xem được", {}, previous, genres)!
      .filters.playableOnly,
    true,
  );
  eq(editDistance("hitpgi", "hitpig"), 1);
  eq(
    lexicalMatches([{ id, localized_title: "Hitpig!" }], "hitpgi")[0]?.item.id,
    id,
  );
  const long = {
    id,
    localized_title: "Only One",
    synopsis: "word ".repeat(100),
    credits: [{ name: "Alice Example", role: "ACTOR" }],
  };
  eq(lexicalMatches([long], "Alice Example")[0]?.item.id, id);
  eq(
    fuseSearch(
      [{ id, localized_title: "Only One" }],
      "nothing",
      [{ id: other, score: 1 }],
      5,
    ),
    [],
  );
  const saved = globalThis.fetch;
  let calls = 0;
  const items = [
    { id, localized_title: "Only One", synopsis: "Original description" },
  ];
  try {
    globalThis.fetch = async () => {
      calls++;
      await new Promise((r) => setTimeout(r, 10));
      return Response.json({
        model: "intfloat/multilingual-e5-small",
        revision: "614241f622f53c4eeff9890bdc4f31cfecc418b3",
        ranking: [{ id, score: 0.85 }],
      });
    };
    const client = new SemanticClient(
      "http://127.0.0.1:8011",
      "test-key",
      true,
    );
    const [one, two] = await Promise.all([
      client.rank(items, "space film"),
      client.rank(items, "SPACE FILM"),
    ]);
    eq(calls, 1);
    eq(one.available, true);
    eq(two.available, true);
    eq((await client.rank(items, "space film")).cacheHit, true);
    await client.rank(
      [{ ...items[0], synopsis: "Changed description" }],
      "space film",
    );
    eq(calls, 2);
    await client.rank([], "space film");
    eq(calls, 2);
    for (const ranking of [
      [{ id: other, score: 0.9 }],
      [{ id, score: 2 }],
      [
        { id, score: 0.9 },
        { id, score: 0.8 },
      ],
    ]) {
      globalThis.fetch = async () =>
        Response.json({
          model: "intfloat/multilingual-e5-small",
          revision: "614241f622f53c4eeff9890bdc4f31cfecc418b3",
          ranking,
        });
      eq(
        (
          await new SemanticClient(
            "http://127.0.0.1:8011",
            "test-key",
            true,
          ).rank(items, "space film")
        ).available,
        false,
      );
    }
    globalThis.fetch = async () => {
      throw Error("Offline");
    };
    eq(
      (
        await new SemanticClient(
          "http://127.0.0.1:8011",
          "test-key",
          true,
        ).rank(items, "space film")
      ).available,
      false,
    );
    eq(
      (
        await new SemanticClient(
          "https://user:secret@bad.test",
          "test-key",
          true,
        ).rank(items, "space film")
      ).available,
      false,
    );
  } finally {
    globalThis.fetch = saved;
  }
  console.log(JSON.stringify({ passed: true, checks, modelLive: false }));
}
main().catch((e) => {
  console.error(
    e instanceof assert.AssertionError ? e.message : "SEARCH_LOGIC_TEST_FAILED",
  );
  process.exitCode = 1;
});
