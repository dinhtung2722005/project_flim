import assert from "node:assert/strict";
import {
  WikipediaSearchClient,
  safeMovieQuery,
  sensitiveWebMessage,
  safeWikipediaUrl,
  webSnapshot,
} from "../packages/assistant/src/web-search";
import { AssistantWebService } from "../apps/api/src/services/assistant-web.service";
let checks = 0;
const eq = (a: unknown, b: unknown) => {
  assert.deepEqual(a, b);
  checks++;
};
const ok = (v: unknown) => {
  assert.ok(v);
  checks++;
};
const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  });
const page = (extra: any = {}) => ({
  ns: 0,
  pageid: 6009939,
  title: "Interstellar (film)",
  description: "2014 film by Christopher Nolan",
  extract: "Interstellar is a science fiction film.",
  revisions: [{ revid: 123456, timestamp: "2026-11-01T00:00:00Z" }],
  ...extra,
});
const data = (pages: any[]) => ({ query: { pages } });
async function main() {
  process.env.ASSISTANT_ENABLED = "false";
  process.env.ASSISTANT_WEB_SEARCH = "true";
  for (const value of [
    null,
    "a",
    "12345",
    "https://localhost",
    "abc@example.com",
    "password abc",
    "API key abc",
    "movie 09012345678",
    "x".repeat(121),
  ])
    eq(safeMovieQuery(value), null);
  eq(safeMovieQuery("  Interstellar  "), "Interstellar");
  for (const value of [
    "Tìm phim email abc",
    "Mật khẩu của tôi là abc",
    "Tìm https://example.test",
    "Tài khoản của tôi",
    "Phim 09012345678",
  ])
    eq(sensitiveWebMessage(value), true);
  eq(sensitiveWebMessage("Tìm phim Interstellar năm 2014"), false);
  for (const value of [
    "http://en.wikipedia.org/wiki/A",
    "https://en.wikipedia.org.evil.test/wiki/A",
    "https://localhost/wiki/A",
    "https://en.wikipedia.org:8443/wiki/A",
    "https://x:y@en.wikipedia.org/wiki/A",
    "javascript:alert(1)",
    "https://en.wikipedia.org/w/api.php",
    "https://en.wikipedia.org/wiki/A?redirect=http://127.0.0.1",
    "https://en.wikipedia.org/w/index.php?oldid=1&action=edit",
  ])
    eq(safeWikipediaUrl(value), null);
  ok(safeWikipediaUrl("https://en.wikipedia.org/wiki/Interstellar_(film)"));
  ok(safeWikipediaUrl("https://en.wikipedia.org/w/index.php?oldid=123"));
  let now = Date.now(),
    calls: any[] = [];
  const client = new WikipediaSearchClient(
    async (input, init) => {
      calls.push({ url: new URL(String(input)), init });
      return json(data([page()]));
    },
    () => now,
  );
  let r = await client.search({ query: "Interstellar", year: 2014 }, true);
  eq(r.status, "FOUND");
  eq(r.results[0].excerpt, "");
  eq(r.results[0].availableOnPlatform, null);
  eq(r.results[0].localTitleId, null);
  eq(calls.length, 1);
  eq(calls[0].url.hostname, "vi.wikipedia.org");
  eq(calls[0].url.searchParams.has("explaintext"), false);
  eq(calls[0].init.redirect, "error");
  eq(calls[0].init.credentials, "omit");
  ok(calls[0].init.headers["User-Agent"].includes("project_flim"));
  ok(calls[0].init.signal);
  r.results[0].title = "mutated";
  r = await client.search({ query: "Interstellar", year: 2014 }, true);
  eq(r.results[0].title, "Interstellar (film)");
  eq(calls.length, 1);
  r = await client.search({ query: "Interstellar", year: 2014 }, false);
  eq(r.results[0].excerpt, "Interstellar is a science fiction film.");
  eq(calls.length, 2);
  eq(calls[1].url.searchParams.get("exintro"), "1");
  now += 900001;
  await client.search({ query: "Interstellar", year: 2014 }, true);
  eq(calls.length, 3);
  let langCalls = 0;
  const languageClient = new WikipediaSearchClient(async () =>
    json(data(++langCalls === 1 ? [] : [page()])),
  );
  r = await languageClient.search({ query: "Interstellar" }, false);
  eq(langCalls, 2);
  eq(r.results[0].language, "en");
  for (const invalid of [
    page({ pageprops: { disambiguation: "" } }),
    page({ description: "2014 soundtrack album" }),
    page({ description: "2014 film score by a composer" }),
    page({ description: "2014 video game" }),
    page({ title: "Unrelated film" }),
    page({ ns: 1 }),
    page({ revisions: [] }),
  ]) {
    const c = new WikipediaSearchClient(async () => json(data([invalid])));
    eq((await c.search({ query: "Interstellar" }, false)).status, "EMPTY");
  }
  eq(
    (
      await new WikipediaSearchClient(async () => json(data([page()]))).search(
        { query: "Interstellar", year: 2020 },
        false,
      )
    ).status,
    "EMPTY",
  );
  eq(
    (
      await new WikipediaSearchClient(async () => json(data([page()]))).search(
        { query: "Interstellar", kind: "SERIES" },
        false,
      )
    ).status,
    "EMPTY",
  );
  let badCalls = 0;
  for (const response of [
    () => json({}, 429),
    () => json({ error: { code: "maxlag" } }),
    () =>
      new Response("<html>error</html>", {
        headers: { "content-type": "text/html" },
      }),
    () =>
      new Response("x".repeat(140000), {
        headers: { "content-type": "application/json" },
      }),
    () =>
      new Response("x", {
        headers: {
          "content-type": "application/json",
          "content-length": "999999",
        },
      }),
  ]) {
    const c = new WikipediaSearchClient(async () => {
      badCalls++;
      return response();
    });
    eq((await c.search({ query: "Interstellar" }, true)).status, "UNAVAILABLE");
  }
  eq(badCalls, 5); // A failure never retries the other language to bypass rate limits.
  const failing = new WikipediaSearchClient(async () => {
    throw Error("Network failed with private diagnostics");
  });
  eq(
    (await failing.search({ query: "Interstellar" }, false)).reason,
    "PROVIDER_ERROR",
  );
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const busy = new WikipediaSearchClient(async () => {
    await gate;
    return json(data([page()]));
  });
  const a = busy.search({ query: "Interstellar" }, false),
    b = busy.search({ query: "Interstellar" }, false);
  eq((await busy.search({ query: "Interstellar" }, false)).reason, "BUSY");
  release();
  await Promise.all([a, b]);
  let budgetCalls = 0;
  const limited = new WikipediaSearchClient(async () => {
    budgetCalls++;
    return json(data([]));
  });
  for (let i = 0; i < 100; i++)
    await limited.search({ query: "Movie " + i }, true);
  eq((await limited.search({ query: "Movie extra" }, true)).reason, "BUDGET");
  eq(budgetCalls, 200);
  const service = new AssistantWebService();
  let supplements = 0;
  service.client = new WikipediaSearchClient(async () => {
    supplements++;
    return json(data([page()]));
  });
  const empty = { kind: "EMPTY", cards: [], warnings: [], answer: "Kho trống" };
  const options = {
    allowExternalSearch: true,
    webQuery: "Interstellar",
    filters: {},
    avoidSpoilers: true,
  };
  eq(
    await service.supplement(
      empty,
      { ...options, allowExternalSearch: false },
      "Tìm phim Interstellar",
    ),
    null,
  );
  eq(supplements, 0);
  eq(await service.supplement({ ...empty, kind: "HELP" }, options, "hi"), null);
  eq(
    (
      await service.supplement(
        empty,
        { ...options, filters: { playableOnly: true } },
        "Tìm phim Interstellar",
      )
    )?.reason,
    "LOCAL_ONLY",
  );
  eq(
    (
      await service.supplement(
        empty,
        { ...options, filters: { genre: "action" } },
        "Tìm phim Interstellar",
      )
    )?.reason,
    "FILTERS_NOT_SUPPORTED",
  );
  eq(
    await service.supplement(
      {
        ...empty,
        kind: "FOUND",
        cards: [
          { name: "Interstellar", synopsis: "Có nội dung", credits: [{}] },
        ],
      },
      options,
      "Nội dung phim này",
    ),
    null,
  );
  eq(
    await service.supplement(empty, options, "Tìm phim Interstellar", true),
    null,
  );
  eq(
    await service.supplement(
      {
        ...empty,
        kind: "FOUND",
        cards: [{ name: "Interstellar", credits: [{ role: "ACTOR" }] }],
      },
      options,
      "Nội dung phim này",
    ),
    null,
  );
  eq(
    (
      await service.supplement(
        {
          ...empty,
          kind: "FOUND",
          cards: [{ name: "Interstellar", credits: [{ role: "ACTOR" }] }],
        },
        options,
        "Đạo diễn phim này",
      )
    )?.status,
    "FOUND",
  );
  const web = await service.supplement(empty, options, "Tìm phim Interstellar");
  eq(web?.status, "FOUND");
  eq(supplements, 1);
  const attached = service.attach(empty, { ...options, webResult: web });
  eq(attached.webSearch.status, "FOUND");
  eq(attached.cards.length, 0);
  ok(attached.answer.includes("Wikipedia"));
  ok(attached.answer.includes("2014 film by Christopher Nolan"));
  ok(attached.answer.includes("[1]"));
  eq(attached.webSearch.answerUsed, true);
  const introAnswer = service.attach(empty, {
    ...options,
    avoidSpoilers: false,
    webResult: {
      ...web,
      textHidden: false,
      results: [{ ...web!.results[0], excerpt: "A source introduction." }],
    },
  });
  ok(introAnswer.answer.includes("A source introduction."));
  const ambiguous = service.attach(empty, {
    ...options,
    webResult: {
      ...web,
      results: [
        web!.results[0],
        { ...web!.results[0], id: "web-another", title: "Interstellar remake" },
      ],
    },
  });
  eq(ambiguous.webSearch.answerUsed, false);
  ok(ambiguous.answer.includes("nhiều mục"));
  eq(
    service.attach(empty, {
      ...options,
      webResult: { ...web, expiresAt: "2000-01-01T00:00:00Z" },
    }).answer,
    empty.answer,
  );
  eq(
    service.attach(
      { ...empty, warnings: ["AGENT_CONTEXT_CHANGED"] },
      { ...options, webResult: web },
    ).webSearch,
    undefined,
  );
  eq(
    service.attach(empty, {
      ...options,
      allowExternalSearch: false,
      webResult: web,
    }).webSearch,
    undefined,
  );
  eq(
    service.attach(empty, {
      ...options,
      webResult: { ...web, expiresAt: "2000-01-01T00:00:00Z" },
    }).webSearch.status,
    "EXPIRED",
  );
  eq(
    service.attach(empty, {
      ...options,
      webResult: { ...web, policyVersion: "unknown" },
    }).webSearch.status,
    "EXPIRED",
  );
  eq(
    service.attach(empty, {
      ...options,
      webResult: {
        ...web,
        results: [{ ...web!.results[0], url: "https://127.0.0.1/" }],
      },
    }).webSearch.status,
    "EXPIRED",
  );
  process.env.ASSISTANT_WEB_SEARCH = "false";
  eq(
    (await service.supplement(empty, options, "Tìm phim Interstellar"))?.status,
    "DISABLED",
  );
  eq(supplements, 1);
  eq(
    service.attach(empty, { ...options, webResult: web }).webSearch.status,
    "DISABLED",
  );
  eq(webSnapshot("EMPTY", true).results, []);
  console.log(
    JSON.stringify({
      event: "assistant.web.unit.passed",
      checks,
      provider: "fixture",
      liveNetwork: false,
    }),
  );
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
