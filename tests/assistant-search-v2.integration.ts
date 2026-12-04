import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
export async function runAssistantSearchV2Checks(c: any) {
  let checks = 0;
  const eq = (a: unknown, b: unknown) => {
    assert.deepEqual(a, b);
    checks++;
  };
  const ok = (v: unknown) => {
    assert.ok(v);
    checks++;
  };
  const old = {
    fast: process.env.ASSISTANT_FAST_PATH,
    semantic: process.env.ASSISTANT_SEMANTIC_SEARCH,
    engine: process.env.ASSISTANT_ENGINE,
  };
  process.env.ASSISTANT_FAST_PATH = "true";
  process.env.ASSISTANT_SEMANTIC_SEARCH = "false";
  process.env.ASSISTANT_ENGINE = "OLLAMA";
  try {
    const actor = await c.seed(),
      other = await c.seed();
    for (const [slug, name] of [
      ["comedy", "Hài"],
      ["horror", "Kinh dị"],
    ])
      await c.f.query(
        "INSERT INTO movie.genres(slug,name) VALUES($1,$2) ON CONFLICT(slug) DO NOTHING",
        [slug, name],
      );
    const good = await c.fixture("Seoul Sunshine"),
      bad = await c.fixture("Seoul Haunted"),
      usa = await c.fixture("American Sunshine");
    for (const [id, country, year] of [
      [good.titleId, "KR", 2024],
      [bad.titleId, "KR", 2022],
      [usa.titleId, "US", 2024],
    ]) {
      await c.f.query(
        "UPDATE movie.titles SET country_codes=ARRAY[$2]::text[],release_year=$3 WHERE id=$1",
        [id, country, year],
      );
      await c.f.query(
        "INSERT INTO movie.title_genres(title_id,genre_id) SELECT $1,id FROM movie.genres WHERE slug='comedy' ON CONFLICT DO NOTHING",
        [id],
      );
      await c.f.query(
        "UPDATE movie.episodes SET publication_status='DRAFT',published_at=NULL WHERE title_id=$1",
        [id],
      );
    }
    await c.f.query(
      "INSERT INTO movie.title_genres(title_id,genre_id) SELECT $1,id FROM movie.genres WHERE slug='horror' ON CONFLICT DO NOTHING",
      [bad.titleId],
    );
    const get = async (u: any, id: string) =>
      (
        await c.expect(
          c.api("get", "/api/v1/assistant/runs/" + id, u.token),
          200,
        )
      ).body;
    const fast = async (message: string, extra: any = {}, user?: any) => {
      user ??= await c.seed();
      const run = await c.create(user, message, extra),
        claim = await c.claim(run.id);
      eq(claim.run.executionMode, "CATALOG");
      eq(claim.run.fastPlan, undefined);
      await c.expect(
        c.internal(run.id, "fast-results", claim.capability, {}),
        200,
      );
      const result = await get(user, run.id);
      eq(result.engine, "CATALOG");
      eq(result.status, "SUCCEEDED");
      return { run: result, user, claim };
    };
    const initial = await fast("Tìm phim Hàn hài sau 2020, không kinh dị");
    eq(
      initial.run.result.cards.map((x: any) => x.id),
      [good.titleId],
    );
    eq(initial.run.result.appliedFilters.country, "KR");
    eq(initial.run.result.appliedFilters.yearFrom, 2021);
    ok(initial.run.result.appliedFilters.genres.includes("comedy"));
    ok(initial.run.result.appliedFilters.excludeGenres.includes("horror"));
    ok(initial.run.result.cards[0].matchReasons.length > 0);
    const refine = await fast(
      "Chỉ lấy phim đang xem được",
      { parentRunId: initial.run.id },
      initial.user,
    );
    eq(refine.run.result.kind, "EMPTY");
    const r = await fast(
      "Giữ thể loại nhưng đổi năm 2022",
      { parentRunId: initial.run.id },
      initial.user,
    );
    eq(r.run.result.appliedFilters.year, 2022);
    eq(r.run.result.appliedFilters.yearFrom, undefined);
    eq(r.run.result.appliedFilters.country, "KR");
    eq(r.run.result.kind, "EMPTY");
    const removed = await fast(
      "Bỏ phim này",
      { parentRunId: initial.run.id },
      initial.user,
    );
    ok(
      removed.run.result.appliedFilters.excludeTitleIds.includes(good.titleId),
    );
    eq(removed.run.result.kind, "EMPTY");
    const changed = await fast(
      "Tìm phim American Sunshine",
      { parentRunId: initial.run.id, filters: {} },
      initial.user,
    );
    eq(
      changed.run.result.cards.map((x: any) => x.id),
      [usa.titleId],
    );
    const path = "/api/v1/assistant/runs/" + initial.run.id + "/feedback";
    const feedback = await c.expect(
      c
        .api("put", path, initial.user.token)
        .send({ rating: "DOWN", reason: "NOT_RELEVANT" }),
      200,
    );
    eq(feedback.body.rating, "DOWN");
    const repeat = await c.expect(
      c
        .api("put", path, initial.user.token)
        .send({ rating: "DOWN", reason: "NOT_RELEVANT" }),
      200,
    );
    eq(repeat.body, feedback.body);
    eq(
      (await get(initial.user, initial.run.id)).userFeedback.reason,
      "NOT_RELEVANT",
    );
    await c.expect(
      c.api("put", path, other.token).send({ rating: "UP" }),
      404,
      "RESOURCE_NOT_FOUND",
    );
    checks++;
    await c.expect(c.api("put", path).send({ rating: "UP" }), 401);
    checks++;
    await c.expect(
      c.api("put", path, initial.user.token).send({ rating: "OTHER" }),
      422,
    );
    checks++;
    await c.expect(
      c
        .api("put", path, initial.user.token)
        .send({ rating: "UP", comment: "private text" }),
      422,
    );
    checks++;
    await c.expect(
      c
        .api("put", path, initial.user.token)
        .send({ rating: "UP", reason: null }),
      422,
    );
    checks++;
    const up = await c.expect(
      c.api("put", path, initial.user.token).send({ rating: "UP" }),
      200,
    );
    eq(up.body.reason, null);
    const pending = await c.create(actor, "Tìm phim Seoul Sunshine");
    await c.expect(
      c
        .api(
          "put",
          "/api/v1/assistant/runs/" + pending.id + "/feedback",
          actor.token,
        )
        .send({ rating: "UP" }),
      409,
    );
    checks++;
    await c.cancel(actor, pending.id);
    await c.expect(
      c
        .api("post", "/api/v1/assistant/runs", actor.token)
        .set("Idempotency-Key", randomUUID())
        .send({ message: "x", executionMode: "CATALOG" }),
      422,
    );
    checks++;
    for (const filters of [
      { yearFrom: 2025, yearTo: 2020 },
      { excludeGenres: ["bad value"] },
      { excludeTitleIds: ["bad"] },
      { genres: ["comedy", "comedy"] },
      { playableOnly: "true" },
    ]) {
      await c.expect(
        c
          .api("post", "/api/v1/assistant/runs", actor.token)
          .set("Idempotency-Key", randomUUID())
          .send({ message: "Tìm phim", filters }),
        422,
      );
      checks++;
    }
    const between = await fast("Tìm phim từ 2023 đến 2025, không phim Mỹ");
    ok(
      between.run.result.cards.every(
        (x: any) =>
          x.year >= 2023 && x.year <= 2025 && !x.countries.includes("US"),
      ),
    );
    const typo = await fast("Tìm phim Seol Sunshne");
    ok(typo.run.result.cards.some((x: any) => x.id === good.titleId));
    const unknownClass = await c.fixture("Unknown Classification");
    await c.f.query(
      "UPDATE movie.titles SET country_codes=ARRAY[]::text[] WHERE id=$1",
      [unknownClass.titleId],
    );
    await c.f.query("DELETE FROM movie.title_genres WHERE title_id=$1", [
      unknownClass.titleId,
    ]);
    eq(
      (await fast("Tìm phim Unknown Classification, không phim Mỹ")).run.result
        .kind,
      "EMPTY",
    );
    eq(
      (await fast("Tìm phim Unknown Classification, không kinh dị")).run.result
        .kind,
      "EMPTY",
    );
    const oldTitle = await c.fixture("Archival Needle");
    await c.f.query(
      "UPDATE movie.titles SET published_at=now()-interval '365 days' WHERE id=$1",
      [oldTitle.titleId],
    );
    const prefix = "search-bulk-" + randomUUID();
    await c.f.query(
      "INSERT INTO movie.titles(kind,slug,localized_title,normalized_title,publication_status,published_at,created_by,updated_by) SELECT 'MOVIE',$1||'-'||n,'Search distractor '||n,'search distractor '||n,'PUBLISHED',now(),$2,$2 FROM generate_series(1,1002) n",
      [prefix, actor.id],
    );
    const archival = await fast("Tìm phim Archival Needle");
    eq(
      archival.run.result.cards.map((x: any) => x.id),
      [oldTitle.titleId],
    );
    const cancelled = await c.create(actor, "Tìm phim Archival Needle"),
      claim = await c.claim(cancelled.id);
    await c.cancel(actor, cancelled.id);
    await c.expect(
      c.internal(cancelled.id, "fast-results", claim.capability, {}),
      409,
    );
    checks++;
    const conflict = await fast("Tìm phim từ 2025 đến 2020");
    eq(conflict.run.result.kind, "NEEDS_INPUT");
    ok(conflict.run.result.answer.includes("mâu thuẫn"));
    // Social utterances never invoke movie search, with fast mode on or off.
    for (const enabled of ["true", "false"]) {
      process.env.ASSISTANT_FAST_PATH = enabled;
      for (const [message, topic] of [
        ["hi", "greeting"],
        ["Xin chào bạn!", "greeting"],
        ["Cảm ơn bạn", "thanks"],
        ["Tạm biệt", "goodbye"],
        ["Bạn là ai?", "capabilities"],
        ["Bạn có thể làm gì?", "capabilities"],
      ]) {
        const social = await fast(message, {
          filters: { year: 2024, country: "KR" },
        });
        eq(social.run.result.kind, "HELP");
        eq(social.run.result.cards.length, 0);
        eq(
          social.run.result.sources.map((s: any) => s.entityId),
          ["chat-" + topic],
        );
        ok(!social.run.result.answer.includes("Chưa tìm thấy"));
        ok(!/[!?]:/.test(social.run.result.answer));
        const steps = await c.f.query(
          "SELECT tool FROM movie.assistant_run_steps WHERE run_id=$1",
          [social.run.id],
        );
        eq(
          steps.rows.map((s: any) => s.tool),
          ["search_help"],
        );
      }
    }
    process.env.ASSISTANT_FAST_PATH = "true";
    const named = await fast("Tìm phim Sunshine", { filters: { year: 2024 } });
    eq(named.run.result.cards.length, 2);
    const ordered = named.run.result.cards.map((x: any) => x.id);
    const hello = await fast("hi", { parentRunId: named.run.id }, named.user);
    const thanks = await fast(
      "cảm ơn",
      { parentRunId: hello.run.id },
      named.user,
    );
    const second = await fast(
      "Nội dung phim thứ hai",
      { parentRunId: thanks.run.id },
      named.user,
    );
    eq(second.claim.run.candidateTitleIds, ordered);
    eq(
      second.run.result.cards.map((x: any) => x.id),
      [ordered[1]],
    );
    const afterSocialRefine = await fast(
      "Chỉ lấy phim đang xem được",
      { parentRunId: thanks.run.id },
      named.user,
    );
    eq(afterSocialRefine.run.result.kind, "EMPTY");
    eq(afterSocialRefine.run.result.appliedFilters.year, 2024);
    const state = await c.f.query(
      "SELECT options FROM movie.assistant_runs WHERE id=$1",
      [afterSocialRefine.run.id],
    );
    eq(state.rows[0].options.searchState.query, "sunshine");
    eq(state.rows[0].options.searchState.filters.playableOnly, true);
    const singleHello = await fast(
      "hello",
      { parentRunId: initial.run.id },
      initial.user,
    );
    const singleFollowup = await fast(
      "Diễn viên phim này",
      { parentRunId: singleHello.run.id },
      initial.user,
    );
    eq(
      singleFollowup.run.result.cards.map((x: any) => x.id),
      [good.titleId],
    );
    // Parent ownership remains enforced for social messages.
    await c.expect(
      c
        .api("post", "/api/v1/assistant/runs", other.token)
        .set("Idempotency-Key", randomUUID())
        .send({ message: "hi", parentRunId: named.run.id }),
      404,
      "RESOURCE_NOT_FOUND",
    );
    checks++;
    // A social turn cannot make a subsequently hidden candidate selectable.
    await c.f.query(
      "UPDATE movie.titles SET publication_status='DRAFT',published_at=NULL WHERE id=$1",
      [ordered[1]],
    );
    await c.expect(
      c
        .api("post", "/api/v1/assistant/runs", named.user.token)
        .set("Idempotency-Key", randomUUID())
        .send({ message: "Nội dung phim thứ hai", parentRunId: hello.run.id }),
      409,
      "AGENT_CONTEXT_CHANGED",
    );
    checks++;
    return checks;
  } finally {
    for (const [key, value] of Object.entries({
      ASSISTANT_FAST_PATH: old.fast,
      ASSISTANT_SEMANTIC_SEARCH: old.semantic,
      ASSISTANT_ENGINE: old.engine,
    }))
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
  }
}
