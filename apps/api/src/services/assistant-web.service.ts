import { Injectable } from "@nestjs/common";
import { assistantConfiguration } from "../assistant.config";
import { normalized } from "../../../../packages/assistant/src/search";
import {
  WikipediaSearchClient,
  safeMovieQuery,
  safeWikipediaUrl,
  webSnapshot,
  type WebSearchSnapshot,
} from "../../../../packages/assistant/src/web-search";
type Row = Record<string, any>;
@Injectable()
export class AssistantWebService {
  client = new WikipediaSearchClient();
  async supplement(
    result: Row,
    options: Row,
    message: string,
    hasCatalogCandidates = false,
  ): Promise<WebSearchSnapshot | null> {
    if (
      options.allowExternalSearch !== true ||
      (result.kind === "EMPTY" &&
        hasCatalogCandidates &&
        !result.webLookupMissing)
    )
      return null;
    if (!assistantConfiguration().web)
      return webSnapshot("DISABLED", options.avoidSpoilers);
    if (
      result.warnings?.length ||
      result.kind === "HELP" ||
      result.kind === "NEEDS_INPUT"
    )
      return null;
    const cards = result.cards ?? [];
    const missingSynopsis =
      !options.avoidSpoilers &&
      /\b(noi dung|tom tat)\b/.test(normalized(message)) &&
      !cards[0]?.synopsis;
    const role = /\b(dao dien)\b/.test(normalized(message))
      ? "DIRECTOR"
      : /\b(dien vien)\b/.test(normalized(message))
        ? "ACTOR"
        : null;
    const missingCredits =
      role !== null &&
      !cards[0]?.credits?.some((credit: Row) => credit.role === role);
    if (
      result.kind !== "EMPTY" &&
      !result.webLookupMissing &&
      !(cards.length === 1 && (missingSynopsis || missingCredits))
    )
      return null;
    const query = safeMovieQuery(options.webQuery);
    if (!query)
      return webSnapshot(
        "SKIPPED",
        options.avoidSpoilers,
        "NO_SAFE_MOVIE_QUERY",
      );
    const f = options.filters ?? {};
    if (
      f.playableOnly ||
      /\b(trong kho|tren website|co video|xem ngay)\b/.test(normalized(message))
    )
      return webSnapshot("SKIPPED", options.avoidSpoilers, "LOCAL_ONLY");
    if (
      Object.entries(f).some(
        ([k, v]) =>
          !["year", "kind"].includes(k) &&
          v !== false &&
          v !== undefined &&
          !(Array.isArray(v) && v.length === 0),
      )
    )
      return webSnapshot(
        "SKIPPED",
        options.avoidSpoilers,
        "FILTERS_NOT_SUPPORTED",
      );
    const snapshot = await this.client.search(
      { query, year: f.year, kind: f.kind },
      options.avoidSpoilers,
    );
    if (result.webLookupMissing) snapshot.reason = "NO_TITLE_MATCH";
    return snapshot;
  }
  attach(result: Row, options: Row) {
    if (
      options.allowExternalSearch !== true ||
      !options.webResult ||
      result.warnings?.length
    )
      return result;
    let web = structuredClone(options.webResult) as WebSearchSnapshot;
    if (!assistantConfiguration().web)
      web = webSnapshot("DISABLED", options.avoidSpoilers);
    else if (
      web.policyVersion !== "wikipedia-v1" ||
      web.provider !== "WIKIPEDIA" ||
      !Number.isFinite(Date.parse(web.expiresAt)) ||
      Date.parse(web.expiresAt) <= Date.now()
    )
      web = webSnapshot("EXPIRED", options.avoidSpoilers);
    else if (
      !Array.isArray(web.results) ||
      web.results.length > 3 ||
      web.results.some(
        (r) => !safeWikipediaUrl(r.url) || !safeWikipediaUrl(r.revisionUrl),
      )
    )
      web = webSnapshot("EXPIRED", options.avoidSpoilers);
    if (options.avoidSpoilers) {
      web.textHidden = true;
      web.results = web.results.map((r) => ({ ...r, excerpt: "" }));
    }
    let answer = result.answer;
    web.answerUsed = false;
    if (web.status === "FOUND" && web.results.length === 1) {
      const source = web.results[0];
      const sourceText =
        (!web.textHidden && source.excerpt) ||
        source.title + ": " + source.description;
      const heading =
        result.kind === "EMPTY" || web.reason === "NO_TITLE_MATCH"
          ? "Theo Wikipedia [1]: "
          : "Thông tin bổ sung từ Wikipedia [1]: ";
      answer =
        (result.kind !== "EMPTY" && web.reason !== "NO_TITLE_MATCH"
          ? result.answer + "\n\n"
          : "") +
        heading +
        sourceText +
        "\n\nThông tin từ nguồn ngoài; chưa xác minh khả năng xem trên pj-Flim.";
      web.answerUsed = true;
    } else if (web.status === "FOUND" && web.results.length > 1) {
      answer =
        result.answer +
        "\n\nCó nhiều mục phù hợp trên Wikipedia. Hãy bổ sung năm hoặc tên đầy đủ để xác định phim; các nguồn được liệt kê bên dưới.";
    }
    return {
      ...result,
      webSearch: web,
      notices: [
        ...(result.notices ?? []),
        ...(web.reason === "NO_TITLE_MATCH"
          ? [
              "Kết quả tìm kiếm nội bộ chưa khớp tên phim bạn hỏi. Nguồn web được trình bày riêng để tham khảo.",
            ]
          : []),
      ],
      answer,
    };
  }
}
