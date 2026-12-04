import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import {
  rankCatalog,
  fuseSearch,
  lexicalMatches,
  normalized,
  SearchItem,
} from "../packages/assistant/src/search";
import { searchPlan } from "../packages/assistant/src/intent";
import { SemanticClient } from "../packages/assistant/src/semantic";
import { assistantConfiguration } from "../apps/api/src/assistant.config";
const topics = [
  [
    "Chrono Lantern",
    "Một kỹ sư chế tạo cỗ máy để trở về quá khứ, thay đổi lịch sử và cứu gia đình.",
    "phim du hành thời gian",
    "Chorno Lantern",
  ],
  [
    "Orbital Home",
    "Phi hành đoàn rời Trái Đất trên phi thuyền, bay qua hố đen để tìm hành tinh mới.",
    "phim khám phá vũ trụ",
    "Orbtial Home",
  ],
  [
    "Silent Classroom",
    "Trường học bỏ hoang có những linh hồn, tiếng động ban đêm và lời nguyền đáng sợ.",
    "phim có ma ở trường học",
    "Slient Classroom",
  ],
  [
    "Father Promise",
    "Người bố đơn thân chăm sóc con gái nhỏ, học cách yêu thương và vượt khó trong cuộc sống.",
    "phim cảm động về tình cha con",
    "Fahter Promise",
  ],
  [
    "Justice Trail",
    "Nữ luật sư bảo vệ một người vô tội trước tòa, tìm chứng cứ để vạch trần vụ án.",
    "phim về luật sư và công lý",
    "Jutsice Trail",
  ],
  [
    "Robot Friend",
    "Một người máy thông minh học cảm xúc, kết bạn với trẻ em và giúp bảo vệ thành phố.",
    "phim về trí tuệ nhân tạo",
    "Roobt Friend",
  ],
  [
    "Kitchen Dreams",
    "Đầu bếp trẻ mở quán ăn, luyện nấu các món truyền thống và tham gia cuộc thi ẩm thực.",
    "phim về nấu ăn",
    "Kitcehn Dreams",
  ],
  [
    "Final Goal",
    "Đội bóng trẻ tập luyện và đoàn kết để giành chức vô địch trong giải đấu lớn.",
    "phim thể thao về bóng đá",
    "Fianl Goal",
  ],
  [
    "Ocean Map",
    "Nhóm cướp biển ra khơi trên thuyền buồm, tìm bản đồ và kho báu trên đảo xa.",
    "phim phiêu lưu săn kho báu trên biển",
    "Ocaen Map",
  ],
  [
    "Last Train",
    "Hai người xa lạ gặp nhau trên chuyến tàu, yêu nhau rồi cố gắng giữ tình yêu qua nhiều năm.",
    "phim lãng mạn về tình yêu",
    "Lsast Train",
  ],
];
const items: SearchItem[] = topics.map((t, i) => ({
  id: "00000000-0000-4000-8000-" + String(i + 1).padStart(12, "0"),
  localized_title: t[0],
  synopsis: t[1],
  aliases: [],
  genres: [],
}));
const variants = (q: string) => [q, q.toUpperCase(), normalized(q), q + "?"];
const genres = [
  { slug: "comedy", name: "Hài" },
  { slug: "horror", name: "Kinh dị" },
  { slug: "action", name: "Hành động" },
  { slug: "romance", name: "Tình cảm" },
];
const filterCases: [string, Record<string, unknown>][] = [
  [
    "Tìm phim Hàn hài sau 2020, không kinh dị",
    {
      country: "KR",
      yearFrom: 2021,
      genres: ["comedy"],
      excludeGenres: ["horror"],
    },
  ],
  ["Tìm phim từ 2010 đến 2020", { yearFrom: 2010, yearTo: 2020 }],
  ["Tìm phim trước 2000", { yearTo: 1999 }],
  ["Tìm phim sau 2000", { yearFrom: 2001 }],
  ["Tìm phim năm 2024", { year: 2024 }],
  ["Tìm phim từ năm 2020", { yearFrom: 2020 }],
  ["Tìm phim đến năm 2025", { yearTo: 2025 }],
  ["Tìm phim bộ Hàn Quốc", { kind: "SERIES", country: "KR" }],
  ["Tìm phim lẻ Nhật Bản", { kind: "MOVIE", country: "JP" }],
  ["Tìm phim Việt Nam", { country: "VN" }],
  ["Tìm phim Trung Quốc", { country: "CN" }],
  ["Tìm phim Mỹ", { country: "US" }],
  ["Tìm phim Thái Lan", { country: "TH" }],
  ["Tìm phim Ấn Độ", { country: "IN" }],
  ["Tìm phim không kinh dị", { excludeGenres: ["horror"] }],
  [
    "Tìm phim hài không hành động",
    { genres: ["comedy"], excludeGenres: ["action"] },
  ],
  ["Tìm phim đang xem được", { playableOnly: true }],
  ["Tìm phim không phim Mỹ", { excludeCountries: ["US"] }],
  ["Tìm phim từ 1990 tới 2010", { yearFrom: 1990, yearTo: 2010 }],
  ["Tìm phim tình cảm năm 2022", { year: 2022, genres: ["romance"] }],
];
async function main() {
  const cfg = assistantConfiguration(),
    semantic = process.argv.includes("--semantic");
  const client = new SemanticClient(
    process.env.ASSISTANT_SEMANTIC_ORIGIN ?? "http://127.0.0.1:8011",
    cfg.agentKey,
    semantic,
  );
  const rows: any[] = [],
    latencies: number[] = [];
  let filterPass = 0;
  for (const [message, expected] of filterCases)
    for (const q of variants(message)) {
      const plan = searchPlan(q, {}, undefined, genres);
      const pass =
        !!plan &&
        Object.entries(expected).every(
          ([k, v]) =>
            JSON.stringify((plan.filters as any)[k]) === JSON.stringify(v),
        );
      if (pass) filterPass++;
      rows.push({
        group: "constraints",
        query: q,
        pass,
        expected,
        actual: plan?.filters,
      });
    }
  for (let i = 0; i < topics.length; i++)
    for (const [group, base] of [
      ["exact", "Tìm phim " + topics[i][0]],
      ["typo", "Tìm phim " + topics[i][3]],
      ["content", topics[i][2]],
    ] as const)
      for (const message of variants(base)) {
        const started = performance.now(),
          plan = searchPlan(message, {}, undefined, genres),
          query = plan?.query ?? normalized(message);
        const baseline = rankCatalog(items, query, 5);
        const sem =
          semantic &&
          !lexicalMatches(items, query).some((x) => ["EXACT", "TITLE", "FUZZY"].includes(x.reason))
            ? await client.rank(items, message)
            : { ranking: [], available: false, cacheHit: false };
        if (semantic && group === "content" && !sem.available)
          throw Error("SEMANTIC_BENCHMARK_UNAVAILABLE");
        const result = fuseSearch(items, query, sem.ranking, 5),
          rank = result.findIndex((x) => x.id === items[i].id) + 1,
          oldRank = baseline.findIndex((x) => x.id === items[i].id) + 1;
        const durationMs = performance.now() - started;
        latencies.push(durationMs);
        rows.push({
          group,
          query: message,
          rank,
          baselineRank: oldRank,
          durationMs,
          semantic: sem.available,
          cacheHit: sem.cacheHit,
        });
      }
  const ranking = rows.filter((x) => x.group !== "constraints"),
    sort = [...latencies].sort((a, b) => a - b);
  const metric = (data: any[], field: string) => ({
    recall1: data.filter((r) => r[field] === 1).length / data.length,
    recall5:
      data.filter((r) => r[field] > 0 && r[field] <= 5).length / data.length,
    mrr5:
      data.reduce(
        (n, r) => n + (r[field] > 0 && r[field] <= 5 ? 1 / r[field] : 0),
        0,
      ) / data.length,
  });
  const report = {
    at: new Date().toISOString(),
    fixture:
      "50 hand-labelled base cases x 4 deterministic spelling/case variants; synthetic movie metadata, not real-user eval",
    cases: rows.length,
    constraintCases: 80,
    constraintPassed: filterPass,
    rankingCases: ranking.length,
    semanticEnabled: semantic,
    baseline: metric(ranking, "baselineRank"),
    current: metric(ranking, "rank"),
    groups: Object.fromEntries(
      ["exact", "typo", "content"].map((group) => [
        group,
        metric(
          ranking.filter((r) => r.group === group),
          "rank",
        ),
      ]),
    ),
    latency: {
      scope: "retrieval/parser only; excludes auth, queue, Qwen and browser",
      p50Ms: sort[Math.floor(sort.length * 0.5)],
      p95Ms: sort[Math.ceil(sort.length * 0.95) - 1],
    },
    rows,
  };
  await mkdir(".local/assistant/upgrade2", { recursive: true });
  await writeFile(
    ".local/assistant/upgrade2/benchmark-" +
      (semantic ? "hybrid" : "lexical") +
      ".json",
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify({ ...report, rows: undefined }));
  assert.equal(rows.length, 200);
  assert.equal(filterPass, 80, "FILTER_BENCHMARK_FAILED");
  assert.ok(report.groups.exact.recall5 >= 0.95);
  assert.ok(report.groups.typo.recall5 >= 0.9);
  if (semantic)
    assert.ok(report.current.recall5 >= 0.9, "HYBRID_RECALL_BELOW_TARGET");
}
main().catch((e) => {
  console.error(
    e instanceof assert.AssertionError
      ? e.message
      : "ASSISTANT_BENCHMARK_FAILED",
  );
  process.exitCode = 1;
});
