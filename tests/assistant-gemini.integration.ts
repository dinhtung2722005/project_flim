import { chromium, expect as browserExpect } from "@playwright/test";
import assert from "node:assert/strict";
import { GeminiClient } from "../packages/assistant/src/gemini";
import { AssistantGenerationService } from "../apps/api/src/services/assistant-generation.service";
import { WikipediaSearchClient } from "../packages/assistant/src/web-search";
import { AssistantWebService } from "../apps/api/src/services/assistant-web.service";
export async function runAssistantGeminiChecks(c: any) {
  let checks = 0,
    calls = 0;
  const eq = (a: unknown, b: unknown) => {
    assert.deepEqual(a, b);
    checks++;
  };
  const ok = (v: unknown) => {
    assert.ok(v);
    checks++;
  };
  const keys = [
    "ASSISTANT_GENERATOR",
    "GEMINI_API_KEY",
    "GEMINI_MODEL",
    "ASSISTANT_FAST_PATH",
    "ASSISTANT_ENGINE",
  ];
  const old = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  const service = c.app.get(
      AssistantGenerationService,
    ) as AssistantGenerationService,
    original = service.client;
  const web = c.app.get(AssistantWebService) as AssistantWebService,
    originalWeb = web.client;
  const install = (fetcher?: typeof fetch) => {
    service.client = new GeminiClient(
      fetcher ??
        (async (_input, init) => {
          calls++;
          const context = JSON.parse(
            JSON.parse(String(init!.body)).contents[0].parts[0].text,
          );
          const source = context.sources[0];
          eq(source.url, undefined);
          return new Response(
            JSON.stringify({
              candidates: [
                {
                  finishReason: "STOP",
                  content: {
                    parts: [
                      {
                        text: JSON.stringify({
                          paragraphs: [
                            {
                              text:
                                source.label +
                                " là phim được giới thiệu theo nguồn hiện có.",
                              sourceIds: [source.id],
                            },
                          ],
                        }),
                      },
                    ],
                  },
                },
              ],
            }),
            { headers: { "content-type": "application/json" } },
          );
        }),
    );
  };
  const get = async (user: any, id: string) =>
    (
      await c.expect(
        c.api("get", "/api/v1/assistant/runs/" + id, user.token),
        200,
      )
    ).body;
  const setup = async (titleId: string) => {
    const user = await c.seed();
    const run = await c.create(user, "Giới thiệu phim này", {
      contextTitleId: titleId,
    });
    const claim = await c.claim(run.id);
    const tool = await c.tool(run.id, claim.capability, "get_title_details", {
      titleId,
    });
    return {
      user,
      run,
      claim,
      body: {
        engine: process.env.ASSISTANT_ENGINE,
        selection: c.selection(tool.evidence),
      },
    };
  };
  try {
    process.env.ASSISTANT_GENERATOR = "GEMINI";
    process.env.GEMINI_API_KEY = "fixture-key-not-real";
    process.env.GEMINI_MODEL = "gemini-3.8-flash";
    process.env.ASSISTANT_FAST_PATH = "false";
    process.env.ASSISTANT_ENGINE = "CATALOG";
    install();
    const film = await c.fixture("Gemini Polaris");
    const first = await setup(film.titleId);
    await c.expect(
      c.internal(first.run.id, "results", first.claim.capability, first.body),
      200,
    );
    let r = await get(first.user, first.run.id);
    eq(r.status, "SUCCEEDED");
    eq(r.engine, "CATALOG");
    eq(r.result.generation.provider, "GEMINI");
    ok(r.result.answer.includes("[Kho 1]"));
    eq(calls, 1);
    // Two-model contract: only OLLAMA retrieval proof can reach Gemini in this profile.
    process.env.ASSISTANT_ENGINE = "OLLAMA";
    process.env.ASSISTANT_FAST_PATH = "false";
    const rag = await setup(film.titleId);
    eq(rag.claim.run.executionMode, undefined); // No Node fast-results shortcut.
    eq(JSON.stringify(rag.claim).includes("fixture-key-not-real"), false);
    const ragOptions = (
      await c.f.query("SELECT options FROM movie.assistant_runs WHERE id=$1", [
        rag.run.id,
      ])
    ).rows[0].options;
    eq(ragOptions.fastPlan, undefined);
    const beforeRag = calls;
    await c.expect(
      c.internal(rag.run.id, "fast-results", rag.claim.capability, {}),
      403,
      "AUTH_FORBIDDEN",
    );
    await c.expect(
      c.internal(rag.run.id, "results", rag.claim.capability, {
        ...rag.body,
        engine: "CATALOG",
      }),
      422,
      "AGENT_ANSWER_INVALID",
    );
    eq(calls, beforeRag);
    await c.expect(
      c.internal(rag.run.id, "results", rag.claim.capability, rag.body),
      200,
    );
    const generatedRag = await get(rag.user, rag.run.id);
    eq(generatedRag.engine, "OLLAMA");
    eq(generatedRag.result.generation.provider, "GEMINI");
    eq(generatedRag.result.cards[0].id, film.titleId);
    eq(calls, beforeRag + 1);
    const brokenRag = await setup(film.titleId),
      beforeFailure = calls;
    await c.expect(
      c.internal(brokenRag.run.id, "failures", brokenRag.claim.capability, {
        code: "AGENT_MODEL_UNAVAILABLE",
      }),
      200,
    );
    const failedRag = await get(brokenRag.user, brokenRag.run.id);
    eq(failedRag.status, "FAILED");
    eq(failedRag.errorCode, "AGENT_MODEL_UNAVAILABLE");
    eq(calls, beforeFailure);
    process.env.ASSISTANT_ENGINE = "CATALOG";
    const stored = await c.f.query(
      "SELECT options FROM movie.assistant_runs WHERE id=$1",
      [first.run.id],
    );
    eq(JSON.stringify(stored.rows).includes("fixture-key-not-real"), false);
    const before = calls;
    await get(first.user, first.run.id);
    await get(first.user, first.run.id);
    eq(calls, before);
    const other = await c.seed();
    await c.expect(
      c.api("get", "/api/v1/assistant/runs/" + first.run.id, other.token),
      404,
    );
    const cap = (
      await c.expect(
        c.api("get", "/api/v1/assistant/capabilities", first.user.token),
        200,
      )
    ).body;
    eq(cap.answerGenerator, "GEMINI");
    eq(JSON.stringify(cap).includes("fixture-key-not-real"), false);
    await c.f.query(
      "UPDATE movie.assistant_runs SET options=jsonb_set(options,'{generationResult,expiresAt}',to_jsonb('2000-01-01T00:00:00Z'::text)) WHERE id=$1",
      [first.run.id],
    );
    r = await get(first.user, first.run.id);
    eq(r.result.generation.reason, "EXPIRED");
    eq(calls, before);
    for (const status of [401, 429, 500]) {
      install(
        async () => new Response("DO_NOT_LEAK_PROVIDER_BODY", { status }),
      );
      const x = await setup(film.titleId);
      await c.expect(
        c.internal(x.run.id, "results", x.claim.capability, x.body),
        200,
      );
      r = await get(x.user, x.run.id);
      eq(r.status, "SUCCEEDED");
      eq(r.result.generation.provider, "TEMPLATE");
      ok(r.result.answer.includes("Gemini Polaris"));
      eq(JSON.stringify(r).includes("DO_NOT_LEAK_PROVIDER_BODY"), false);
    }
    install(
      async () =>
        new Response(
          JSON.stringify({
            candidates: [
              {
                finishReason: "STOP",
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        paragraphs: [
                          { text: "Bịa điểm 99.9", sourceIds: ["unknown"] },
                        ],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
        ),
    );
    const bad = await setup(film.titleId);
    await c.expect(
      c.internal(bad.run.id, "results", bad.claim.capability, bad.body),
      200,
    );
    eq(
      (await get(bad.user, bad.run.id)).result.generation.reason,
      "INVALID_RESPONSE",
    );
    // Real completion is pending while provider responds; cancellation must still win.
    let release!: () => void, entered!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve)),
      started = new Promise<void>((resolve) => (entered = resolve));
    install(async () => {
      entered();
      await gate;
      return new Response("{}", { status: 503 });
    });
    const pending = await setup(film.titleId);
    const completion = c
      .internal(
        pending.run.id,
        "results",
        pending.claim.capability,
        pending.body,
      )
      .then((r: any) => r);
    await started;
    await c.cancel(pending.user, pending.run.id);
    release();
    eq((await completion).status, 409);
    eq((await get(pending.user, pending.run.id)).status, "CANCELLED");
    // Current eligibility is rechecked after network I/O and on every poll.
    let releaseHidden!: () => void, enteredHidden!: () => void;
    const gateHidden = new Promise<void>(
        (resolve) => (releaseHidden = resolve),
      ),
      startedHidden = new Promise<void>((resolve) => (enteredHidden = resolve));
    install(async () => {
      enteredHidden();
      await gateHidden;
      return new Response("{}", { status: 503 });
    });
    const hiddenFilm = await c.fixture("Gemini Pending Hidden"),
      hidden = await setup(hiddenFilm.titleId);
    const hiddenCompletion = c
      .internal(hidden.run.id, "results", hidden.claim.capability, hidden.body)
      .then((r: any) => r);
    await startedHidden;
    await c.f.query(
      "UPDATE movie.titles SET publication_status='DRAFT',published_at=NULL,version=version+1 WHERE id=$1",
      [hiddenFilm.titleId],
    );
    releaseHidden();
    eq((await hiddenCompletion).status, 409);
    await c.cancel(hidden.user, hidden.run.id);
    install();
    // Web fallback is supplied as a bounded, cited source, not an executable tool.
    web.client = new WikipediaSearchClient(
      async () =>
        new Response(
          JSON.stringify({
            query: {
              pages: [
                {
                  ns: 0,
                  pageid: 999,
                  title: "Moonrise Kingdom (film)",
                  description: "2012 film by Wes Anderson",
                  extract: "Two young characters leave their island community.",
                  revisions: [
                    { revid: 123456, timestamp: "2026-11-01T00:00:00Z" },
                  ],
                },
              ],
            },
          }),
          { headers: { "content-type": "application/json" } },
        ),
    );
    process.env.ASSISTANT_FAST_PATH = "true";
    const webUser = await c.seed(),
      webRun = await c.create(webUser, 'Tìm phim "Moonrise Kingdom"', {
        allowExternalSearch: true,
        avoidSpoilers: false,
      }),
      webClaim = await c.claim(webRun.id);
    await c.expect(
      c.internal(webRun.id, "fast-results", webClaim.capability, {}),
      200,
    );
    r = await get(webUser, webRun.id);
    eq(r.result.webSearch.status, "FOUND");
    eq(r.result.generation.provider, "GEMINI");
    ok(r.result.answer.includes("[1]"));
    ok(r.result.answer.includes("chưa xác minh khả năng xem"));
    eq(r.result.generation.references[0].id, "W1");
    eq(r.result.webSearch.answerUsed, true);
    if (process.env.PJ_FLIM_TEST_ASSISTANT_WEB_BROWSER === "true") {
      if (!c.app.getHttpServer().listening) await c.app.listen(0, "127.0.0.1");
      const origin = "http://127.0.0.1:" + c.app.getHttpServer().address().port;
      const viewer = await c.seed();
      const browser = await chromium.launch({
        executablePath:
          process.env.PJ_FLIM_CHROME_PATH ||
          "C:/Program Files/Google/Chrome/Application/chrome.exe",
        headless: true,
      });
      try {
        const context = await browser.newContext({
          baseURL: origin,
          viewport: { width: 390, height: 844 },
        });
        await context.addInitScript(
          (token) =>
            sessionStorage.setItem(
              "pj-flim.auth",
              JSON.stringify({
                accessToken: token,
                refreshToken: "fixture-not-used",
              }),
            ),
          viewer.token,
        );
        const page = await context.newPage();
        const errors: string[] = [];
        page.on("pageerror", (e) => errors.push(e.name));
        await page.goto("/assistant");
        await browserExpect(
          page.getByText(
            "Gemini diễn đạt câu trả lời từ dữ liệu phim công khai",
            { exact: false },
          ),
        ).toBeVisible();
        checks++;
        await page
          .getByLabel("Câu hỏi cho trợ lý phim")
          .fill('Tìm phim "Moonrise Kingdom"');
        const response = page.waitForResponse(
          (response) =>
            response.url().endsWith("/api/v1/assistant/runs") &&
            response.request().method() === "POST",
        );
        await page.getByRole("button", { name: "Gửi", exact: true }).click();
        const created = await (await response).json();
        const lease = await c.claim(created.id);
        await c.expect(
          c.internal(created.id, "fast-results", lease.capability, {}),
          200,
        );
        await browserExpect(
          page.getByText("Gemini · Tra cứu nhanh", { exact: false }),
        ).toBeVisible();
        checks++;
        await browserExpect(
          page.locator(".assistant-answer-text"),
        ).toContainText("[1]");
        checks++;
        eq(
          await page
            .locator(
              "script[src*='generativelanguage'],iframe[src*='generativelanguage']",
            )
            .count(),
          0,
        );
        eq(errors, []);
        ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
        await page.setViewportSize({ width: 1280, height: 900 });
        ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
      } finally {
        await browser.close();
      }
    }
    // Completed public title becomes hidden: never replay generated prose.
    await c.f.query(
      "UPDATE movie.titles SET publication_status='DRAFT',published_at=NULL,version=version+1 WHERE id=$1",
      [film.titleId],
    );
    r = await get(first.user, first.run.id);
    eq(r.result.generation.provider, "TEMPLATE");
    eq(r.result.cards.length, 0);
    eq(r.result.answer.includes("Gemini Polaris"), false);
    return { checks, providerLive: false };
  } finally {
    service.client = original;
    web.client = originalWeb;
    for (const [k, v] of Object.entries(old))
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
  }
}
