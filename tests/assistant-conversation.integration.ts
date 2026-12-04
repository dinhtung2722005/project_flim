import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { rankSimilarCatalog } from "../packages/assistant/src/search";

export async function runAssistantConversationChecks(c: any) {
  let checks = 0;
  const eq = (a: unknown, b: unknown) => {
    assert.deepEqual(a, b);
    checks++;
  };
  const ok = (v: unknown) => {
    assert.ok(v);
    checks++;
  };
  const actor = await c.seed(),
    other = await c.seed();
  const seed = await c.fixture("Conversation source"),
    first = await c.fixture("Conversation first"),
    second = await c.fixture("Conversation second"),
    hidden = await c.fixture("Conversation hidden", false);
  const genre = randomUUID(),
    slug = "conversation-" + randomUUID();
  await c.f.query(
    "INSERT INTO movie.genres(id,slug,name) VALUES($1,$2,'Conversation genre')",
    [genre, slug],
  );
  for (const id of [
    seed.titleId,
    first.titleId,
    second.titleId,
    hidden.titleId,
  ])
    await c.f.query(
      "INSERT INTO movie.title_genres(title_id,genre_id) VALUES($1,$2)",
      [id, genre],
    );
  await c.f.query(
    "UPDATE movie.episodes SET publication_status='DRAFT',published_at=NULL WHERE id=$1",
    [second.episodeId],
  );
  const get = async (u: any, id: string) =>
    (await c.expect(c.api("get", "/api/v1/assistant/runs/" + id, u.token), 200))
      .body;
  const start = async (message: string, extra: any = {}) => {
    // Keep independent cases below per-user rate quotas.
    const user = await c.seed();
    const run = await c.create(user, message, extra),
      claim = await c.claim(run.id);
    return { user, run, cap: claim.capability, claimed: claim.run };
  };
  const done = async (r: any, data: any, kind = "FOUND") =>
    c.expect(
      c.internal(r.run.id, "results", r.cap, {
        engine: "CATALOG",
        selection: c.selection(data.evidence, kind),
      }),
      200,
    );
  const r = await start("Phim tương tự?", {
    contextTitleId: seed.titleId,
    filters: { genre: slug, year: 2026 },
    limit: 2,
  });
  const related = await c.tool(r.run.id, r.cap, "search_catalog", {
    query: "",
    similarTo: seed.titleId,
    limit: 2,
  });
  eq(related.evidence.length, 2);
  ok(
    related.evidence.every(
      (e: any) => ![seed.titleId, hidden.titleId].includes(e.entityId),
    ),
  );
  eq(related.dependencies[0].entityId, seed.titleId);
  eq(
    related.evidence.find((e: any) => e.entityId === second.titleId).fields
      .hasPlayableVideo,
    false,
  );
  await done(r, related);
  const rendered = await get(r.user, r.run.id);
  ok(rendered.result.sources.some((s: any) => s.entityId === seed.titleId));
  ok(rendered.result.answer.includes("tương tự"));
  const expected = rendered.result.cards.map((x: any) => x.id);
  const follow = await c.create(r.user, "Phim thứ hai?", {
    parentRunId: r.run.id,
  });
  eq(follow.contextTitleId, null);
  const fc = await c.claim(follow.id);
  eq(fc.run.candidateTitleIds, expected);
  eq(fc.run.filters, { genre: slug, year: 2026 });
  await c.cancel(r.user, follow.id);
  const clear = await c.create(r.user, "Tìm phim khác", {
    parentRunId: r.run.id,
    filters: {},
  });
  const cc = await c.claim(clear.id);
  eq(cc.run.filters, {});
  await c.cancel(r.user, clear.id);
  await c.expect(
    c
      .api("post", "/api/v1/assistant/runs", other.token)
      .set("Idempotency-Key", randomUUID())
      .send({ message: "Phim thứ hai?", parentRunId: r.run.id }),
    404,
    "RESOURCE_NOT_FOUND",
  );
  await c.expect(
    c
      .api("post", "/api/v1/assistant/runs", actor.token)
      .set("Idempotency-Key", randomUUID())
      .send({ message: "x", candidateTitleIds: [first.titleId] }),
    422,
  );
  const playable = await start("Chỉ phim đang xem được", {
    filters: { genre: slug },
  });
  const available = await c.tool(
    playable.run.id,
    playable.cap,
    "search_catalog",
    { query: "", similarTo: seed.titleId, playableOnly: true },
  );
  eq(
    available.evidence.map((e: any) => e.entityId),
    [first.titleId],
  );
  await c.expect(
    c.internal(playable.run.id, "tools", playable.cap, {
      callId: randomUUID(),
      tool: "search_catalog",
      args: { query: "", playableOnly: "true" },
    }),
    422,
  );
  await c.expect(
    c.internal(playable.run.id, "tools", playable.cap, {
      callId: randomUUID(),
      tool: "search_catalog",
      args: { query: "", similarTo: "https://bad.test" },
    }),
    422,
  );
  await c.expect(
    c.internal(playable.run.id, "tools", playable.cap, {
      callId: randomUUID(),
      tool: "search_catalog",
      args: { query: "", similarTo: hidden.titleId },
    }),
    404,
    "RESOURCE_NOT_FOUND",
  );
  await c.cancel(playable.user, playable.run.id);
  // A removed candidate must not silently shift ordinal positions.
  await c.f.query(
    "UPDATE movie.titles SET publication_status='UNPUBLISHED' WHERE id=$1",
    [expected[0]],
  );
  await c.expect(
    c
      .api("post", "/api/v1/assistant/runs", r.user.token)
      .set("Idempotency-Key", randomUUID())
      .send({ message: "Phim thứ hai?", parentRunId: r.run.id }),
    409,
    "AGENT_CONTEXT_CHANGED",
  );
  await c.f.query(
    "UPDATE movie.titles SET publication_status='PUBLISHED' WHERE id=$1",
    [expected[0]],
  );
  // Revalidate the source used to rank recommendations, even when it is not a returned card.
  await c.f.query(
    "UPDATE movie.titles SET publication_status='UNPUBLISHED' WHERE id=$1",
    [seed.titleId],
  );
  const stale = await get(r.user, r.run.id);
  eq(stale.result.warnings, ["AGENT_CONTEXT_CHANGED"]);
  eq(stale.result.cards, []);
  ok(!JSON.stringify(stale.result).includes("Conversation source"));
  await c.f.query(
    "UPDATE movie.titles SET publication_status='PUBLISHED' WHERE id=$1",
    [seed.titleId],
  );
  const changed = await start("Tương tự", { filters: { genre: slug } });
  const before = await c.tool(changed.run.id, changed.cap, "search_catalog", {
    query: "",
    similarTo: seed.titleId,
    limit: 2,
  });
  await c.f.query("UPDATE movie.titles SET version=version+1 WHERE id=$1", [
    seed.titleId,
  ]);
  await c.expect(
    c.internal(changed.run.id, "results", changed.cap, {
      engine: "CATALOG",
      selection: c.selection(before.evidence),
    }),
    409,
    "AGENT_CONTEXT_CHANGED",
  );
  await c.cancel(changed.user, changed.run.id);
  const same1 = await c.fixture("Tên Phim Trùng"),
    same2 = await c.fixture("Tên Phim Trùng");
  const ambiguity = await start("Review tên phim trùng");
  const matches = await c.tool(
    ambiguity.run.id,
    ambiguity.cap,
    "search_catalog",
    { query: "ten phim trung", limit: 5 },
  );
  eq(matches.ambiguous, true);
  eq(
    new Set(matches.evidence.map((e: any) => e.entityId)),
    new Set([same1.titleId, same2.titleId]),
  );
  await c.cancel(ambiguity.user, ambiguity.run.id);
  const episode = await start("Phim này có tập nào?", {
    contextTitleId: second.titleId,
  });
  const emptyEpisodes = await c.tool(
    episode.run.id,
    episode.cap,
    "get_published_episodes",
    { titleId: second.titleId },
  );
  await done(episode, emptyEpisodes);
  ok(
    (await get(episode.user, episode.run.id)).result.answer.includes(
      "Chưa có tập đủ điều kiện phát",
    ),
  );
  const item = (id: string, g: string[], year = 2026, credits: any[] = []) => ({
    id,
    localized_title: id,
    release_year: year,
    genres: g.map((slug) => ({ slug, name: slug })),
    credits,
  });
  const base = item("seed", ["a", "b"], 2026, [
    { name: "Actor", role: "ACTOR" },
  ]);
  eq(
    rankSimilarCatalog(
      [
        base,
        item("near", ["a", "b"], 2025),
        item("actor", [], 2026, [{ name: "Actor", role: "ACTOR" }]),
        item("irrelevant", [], 2026),
        item("partial", ["a"], 2026),
      ],
      base,
      5,
    ).map((x) => x.id),
    ["near", "partial", "actor"],
  );
  eq(rankSimilarCatalog([item("other", [], 2026)], item("empty", []), 5), []);
  return checks;
}
