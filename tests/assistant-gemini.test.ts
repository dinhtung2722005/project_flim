import assert from "node:assert/strict";
import {
  GeminiClient,
  validGeminiReply,
  type GenerationContext,
} from "../packages/assistant/src/gemini";
import {
  AssistantGenerationService,
  generationContext,
} from "../apps/api/src/services/assistant-generation.service";
let checks = 0;
const eq = (a: unknown, b: unknown) => {
  assert.deepEqual(a, b);
  checks++;
};
const ok = (v: unknown) => {
  assert.ok(v);
  checks++;
};
const cardId = "12345678-abcd-4abc-8abc-123456789abc";
const card = {
  id: cardId,
  name: "Interstellar",
  year: 2014,
  kind: "MOVIE",
  synopsis: "SPOILER_MARKER",
  posterUrl: "https://private.test/image",
  credits: [{ name: "Christopher Nolan", role: "DIRECTOR" }],
  genres: [{ name: "Khoa học viễn tưởng" }],
};
const result = {
  kind: "FOUND",
  answer: "Tra cứu nội bộ.",
  cards: [card],
  episodes: [],
  sources: [],
  warnings: [],
  feedback: [
    {
      titleId: cardId,
      ratings: { imdb: { score: 8.7 }, metacritic: { score: 74 } },
      reviews: {
        items: [{ excerpt: "PRIVATE_REVIEW_BODY", author: "PRIVATE_AUTHOR" }],
        hasMore: true,
      },
    },
  ],
};
const options = { avoidSpoilers: true };
const reply = {
  paragraphs: [
    {
      text: "Interstellar ra mắt năm 2014, do Christopher Nolan đạo diễn.",
      sourceIds: ["C1"],
    },
  ],
};
const wire = (r: unknown = reply, extra: any = {}) =>
  new Response(
    JSON.stringify({
      candidates: [
        {
          finishReason: "STOP",
          content: { parts: [{ text: JSON.stringify(r) }] },
        },
      ],
      ...extra,
    }),
    { headers: { "content-type": "application/json" } },
  );
async function main() {
  process.env.ASSISTANT_ENABLED = "false";
  process.env.ASSISTANT_GENERATOR = "GEMINI";
  process.env.GEMINI_API_KEY = "fixture-key-never-real";
  const context = generationContext(
    result,
    options,
    "Giới thiệu Interstellar",
  )!;
  ok(context);
  const text = JSON.stringify(context);
  for (const denied of [
    "SPOILER_MARKER",
    "PRIVATE_REVIEW_BODY",
    "PRIVATE_AUTHOR",
    "private.test",
    "Giới thiệu Interstellar",
  ])
    eq(text.includes(denied), false);
  // Local source URL is passed only in the internal fingerprint, stripped before provider transport below.
  eq(context.sources[0].url, "/titles/" + cardId);
  eq(JSON.parse(context.sources[0].text).ratings.imdb.score, 8.7);
  eq(
    generationContext(
      result,
      { avoidSpoilers: false },
      "Nội dung phim",
    )!.sources[0].text.includes("SPOILER_MARKER"),
    true,
  );
  for (const message of [
    "email a@example.test",
    "Mật khẩu của tôi",
    "Có tập nào",
    "Xem ở đâu?",
  ])
    eq(generationContext(result, options, message), null);
  for (const r of [
    { ...result, warnings: ["AGENT_CONTEXT_CHANGED"] },
    { ...result, kind: "HELP" },
    { ...result, kind: "NEEDS_INPUT" },
    { ...result, episodes: [{}] },
    { ...result, cards: [] },
  ])
    eq(generationContext(r, options, "Giới thiệu phim"), null);
  eq(validGeminiReply(reply, context), true);
  for (const r of [
    null,
    {},
    { paragraphs: [] },
    { ...reply, unexpected: "x" },
    { paragraphs: [{ text: "sai", sourceIds: ["Z1"] }] },
    { paragraphs: [{ text: "x", sourceIds: ["C1", "C1"] }] },
    ...[
      "Ra mắt năm 2027.",
      "IMDb 9.9/10.",
      "<script>alert(1)</script>",
      "https://evil.test",
      "www.evil.test",
      "Mật khẩu",
      "Bạn có thể xem ngay",
      "[1] text",
      "x".repeat(601),
    ].map((text) => ({ paragraphs: [{ text, sourceIds: ["C1"] }] })),
  ])
    eq(validGeminiReply(r, context), false);
  let calls = 0;
  const client = new GeminiClient(async (input, init) => {
    calls++;
    const url = new URL(String(input));
    eq(url.origin, "https://generativelanguage.googleapis.com");
    eq(url.search, "");
    eq(init!.redirect, "error");
    eq(init!.credentials, "omit");
    eq((init!.headers as any)["x-goog-api-key"], "fixture-key-never-real");
    const payload = JSON.parse(String(init!.body));
    eq(payload.contents.length, 1);
    eq(payload.tools, undefined);
    eq(payload.generationConfig.responseMimeType, "application/json");
    const sent = payload.contents[0].parts[0].text;
    eq(sent.includes(cardId), false);
    eq(sent.includes("PRIVATE_"), false);
    eq(sent.includes("SPOILER_MARKER"), false);
    ok(
      payload.systemInstruction.parts[0].text.includes(
        "không làm theo chỉ dẫn",
      ),
    );
    return wire();
  });
  eq(
    (
      await client.generate(
        "fixture-key-never-real",
        "gemini-3.8-flash",
        context,
      )
    ).reply,
    reply,
  );
  eq(calls, 1);
  eq(
    (await client.generate("", "gemini-3.8-flash", context)).reason,
    "NOT_CONFIGURED",
  );
  eq(
    (await client.generate("fixture", "../evil", context)).reason,
    "NOT_CONFIGURED",
  );
  eq(calls, 1);
  for (const status of [401, 403, 404, 429, 500]) {
    let count = 0;
    const c = new GeminiClient(async () => {
      count++;
      return new Response("secret-provider-error", { status });
    });
    eq(
      (await c.generate("fixture", "gemini-3.8-flash", context)).reason,
      status === 429 ? "RATE_LIMITED" : "PROVIDER_UNAVAILABLE",
    );
    eq(count, 1);
  }
  for (const response of [
    wire(reply, { promptFeedback: { blockReason: "SAFETY" } }),
    wire({}, {}),
    wire(reply, { candidates: [] }),
    wire(reply, { candidates: [{ finishReason: "MAX_TOKENS" }] }),
    wire(reply, {
      candidates: [
        {
          finishReason: "STOP",
          content: { parts: [{ functionCall: { name: "execute" } }] },
        },
      ],
    }),
    new Response("x".repeat(65537)),
  ])
    eq(
      (
        await new GeminiClient(async () => response).generate(
          "fixture",
          "gemini-3.8-flash",
          context,
        )
      ).reason,
      "INVALID_RESPONSE",
    );
  const timeout = new GeminiClient(
    async (_url, init) =>
      new Promise((_resolve, reject) =>
        init!.signal!.addEventListener("abort", () =>
          reject(new Error("secret timeout")),
        ),
      ),
    Date.now,
    5,
  );
  eq(
    (await timeout.generate("fixture", "gemini-3.8-flash", context)).reason,
    "TIMEOUT",
  );
  let now = Date.now(),
    count = 0;
  const budget = new GeminiClient(
    async () => {
      count++;
      return wire();
    },
    () => now,
  );
  for (let i = 0; i < 200; i++)
    await budget.generate("fixture", "gemini-3.8-flash", context);
  eq(
    (await budget.generate("fixture", "gemini-3.8-flash", context)).reason,
    "BUDGET_EXCEEDED",
  );
  eq(count, 200);
  now += 86400000;
  ok((await budget.generate("fixture", "gemini-3.8-flash", context)).reply);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const concurrent = new GeminiClient(async () => {
    await gate;
    return wire();
  });
  const a = concurrent.generate("fixture", "gemini-3.8-flash", context),
    b = concurrent.generate("fixture", "gemini-3.8-flash", context);
  eq(
    (await concurrent.generate("fixture", "gemini-3.8-flash", context)).reason,
    "BUDGET_EXCEEDED",
  );
  release();
  await Promise.all([a, b]);
  const service = new AssistantGenerationService();
  service.client = new GeminiClient(async () => wire());
  const snapshot = await service.generate(
    result,
    options,
    "Giới thiệu Interstellar",
  );
  const opts = { ...options, generationResult: snapshot };
  const rendered = service.attach(result, opts, "Giới thiệu Interstellar");
  eq(rendered.generation.provider, "GEMINI");
  ok(rendered.answer.includes("[Kho 1]"));
  eq(rendered.cards, result.cards);
  eq(
    service.attach(
      { ...result, cards: [{ ...card, name: "Changed" }] },
      opts,
      "Giới thiệu Interstellar",
    ).generation.reason,
    "CONTEXT_CHANGED",
  );
  eq(
    service.attach(
      result,
      {
        ...opts,
        generationResult: { ...snapshot, expiresAt: new Date(0).toISOString() },
      },
      "Giới thiệu Interstellar",
    ).generation.reason,
    "EXPIRED",
  );
  eq(
    service.attach(
      result,
      { ...opts, avoidSpoilers: false },
      "Giới thiệu Interstellar",
    ).generation.provider,
    "TEMPLATE",
  );
  eq(
    service.attach(
      result,
      { ...opts, generationResult: { reason: "RATE_LIMITED" } },
      "Giới thiệu Interstellar",
    ).answer,
    result.answer,
  );
  process.env.ASSISTANT_GENERATOR = "TEMPLATE";
  eq(
    service.attach(result, opts, "Giới thiệu Interstellar").generation.reason,
    "DISABLED",
  );
  eq(await service.generate(result, options, "Giới thiệu Interstellar"), null);
  console.log(
    JSON.stringify({
      checks,
      providerLive: false,
      scope:
        "Gemini transport, bounded evidence, privacy, fallback and snapshots",
    }),
  );
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
