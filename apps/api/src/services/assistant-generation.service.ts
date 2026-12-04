import { Injectable } from "@nestjs/common";
import { createHash } from "node:crypto";
import { assistantConfiguration } from "../assistant.config";
import { normalized } from "../../../../packages/assistant/src/search";
import {
  sensitiveWebMessage,
  safeWikipediaUrl,
} from "../../../../packages/assistant/src/web-search";
import {
  GeminiClient,
  validGeminiReply,
  type GenerationContext,
  type GenerationSource,
} from "../../../../packages/assistant/src/gemini";
type Row = Record<string, any>;
const clean = (s: unknown, max = 700) =>
  typeof s === "string"
    ? s
        .replace(/<[^>]*>/g, "")
        .replace(/[\u0000-\u001f\u007f]/g, " ")
        .trim()
        .slice(0, max)
    : "";
export function generationContext(
  result: Row,
  options: Row,
  message: string,
): GenerationContext | null {
  if (
    result.warnings?.length ||
    ["HELP", "NEEDS_INPUT"].includes(result.kind) ||
    result.episodes?.length
  )
    return null;
  // No raw question, transcript, private history, provider review body, media URL or user/session ID leaves Node.
  const n = normalized(message);
  if (
    sensitiveWebMessage(message) ||
    /\b(tap|mua|episode|season|xem o dau|xem ngay)\b/.test(n)
  )
    return null;
  const task = /\b(diem|imdb|metacritic|review|danh gia)\b/.test(n)
    ? "Trình bày điểm số và tình trạng review; giữ rõ nguồn và thang điểm."
    : /\b(dao dien)\b/.test(n)
      ? "Cho biết đạo diễn theo dữ liệu nguồn."
      : /\b(dien vien)\b/.test(n)
        ? "Cho biết diễn viên theo dữ liệu nguồn."
        : /\b(noi dung|tom tat)\b/.test(n)
          ? "Giới thiệu nội dung phim trong giới hạn tránh spoiler."
          : "Giới thiệu ngắn các phim tìm được theo nguồn; phân biệt dữ liệu nội bộ và nguồn ngoài.";
  const sources: GenerationSource[] = [];
  const web = result.webSearch;
  if (web?.status === "FOUND" && web.results?.length > 1) return null; // Keep disambiguation intact.
  if (web?.reason !== "NO_TITLE_MATCH")
    for (const card of (result.cards ?? []).slice(0, 5)) {
      if (!/^[a-f0-9-]{36}$/i.test(card.id)) continue;
      const f = (result.feedback ?? []).find((f: Row) => f.titleId === card.id);
      const score = (r: Row | undefined) =>
        typeof r?.score === "number" ? r.score : null;
      const fact = {
        name: clean(card.name, 150),
        year: Number.isInteger(card.year) ? card.year : null,
        kind: card.kind === "SERIES" ? "SERIES" : "MOVIE",
        genres: (card.genres ?? [])
          .slice(0, 8)
          .map((g: Row) => clean(g.name, 60)),
        credits: (card.credits ?? []).slice(0, 10).map((c: Row) => ({
          name: clean(c.name, 100),
          role: ["ACTOR", "DIRECTOR", "WRITER", "PRODUCER"].includes(c.role)
            ? c.role
            : "OTHER",
        })),
        ...(!options.avoidSpoilers ? { synopsis: clean(card.synopsis) } : {}),
        ...(f
          ? {
              ratings: {
                provider: "OMDb",
                imdb: { score: score(f.ratings?.imdb), scale: 10 },
                metacritic: { score: score(f.ratings?.metacritic), scale: 100 },
              },
              reviews: {
                provider: "TMDB",
                displayedCount: f.reviews?.items?.length ?? 0,
                hasMore: f.reviews?.hasMore === true,
                textNotProvided: true,
              },
            }
          : {}),
      };
      sources.push({
        id: "C" + (sources.length + 1),
        label: fact.name,
        text: JSON.stringify(fact),
        url: "/titles/" + card.id,
      });
    }
  if (web?.status === "FOUND")
    for (const [i, w] of (web.results ?? []).entries()) {
      if (!safeWikipediaUrl(w.url) || !safeWikipediaUrl(w.revisionUrl))
        continue;
      sources.push({
        id: "W" + (i + 1),
        label: clean(w.title, 150),
        url: w.revisionUrl,
        text: JSON.stringify({
          title: clean(w.title, 150),
          description: clean(w.description, 250),
          ...(!options.avoidSpoilers && !web.textHidden
            ? { excerpt: clean(w.excerpt) }
            : {}),
          availableOnPlatform: "UNKNOWN",
        }),
      });
    }
  if (
    !sources.length ||
    sources.some((s) => sensitiveWebMessage(s.label + " " + s.text))
  )
    return null;
  return { task, avoidSpoilers: options.avoidSpoilers === true, sources };
}
const fingerprint = (context: GenerationContext) =>
  createHash("sha256").update(JSON.stringify(context)).digest("hex");
@Injectable()
export class AssistantGenerationService {
  client = new GeminiClient();
  async generate(result: Row, options: Row, message: string) {
    const cfg = assistantConfiguration();
    if (!cfg.gemini) return null;
    const context = generationContext(result, options, message);
    if (!context) return { reason: "NO_SAFE_CONTEXT" };
    const generated = await this.client.generate(
      cfg.geminiKey,
      cfg.geminiModel,
      context,
    );
    const now = Date.now();
    return {
      policyVersion: "gemini-v1",
      contextHash: fingerprint(context),
      model: cfg.geminiModel,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(
        Math.min(
          now + 900000,
          result.webSearch?.status === "FOUND"
            ? Date.parse(result.webSearch.expiresAt)
            : Infinity,
        ),
      ).toISOString(),
      ...generated,
    };
  }
  attach(result: Row, options: Row, message: string): Row {
    const snapshot = options.generationResult;
    if (!snapshot) return result;
    const fallback = (reason: string) => ({
      ...result,
      generation: { provider: "TEMPLATE", status: "FALLBACK", reason },
    });
    if (!assistantConfiguration().gemini) return fallback("DISABLED");
    if (!snapshot.reply)
      return fallback(snapshot.reason ?? "PROVIDER_UNAVAILABLE");
    const context = generationContext(result, options, message);
    if (
      !context ||
      snapshot.policyVersion !== "gemini-v1" ||
      fingerprint(context) !== snapshot.contextHash
    )
      return fallback("CONTEXT_CHANGED");
    if (
      !Number.isFinite(Date.parse(snapshot.expiresAt)) ||
      Date.parse(snapshot.expiresAt) <= Date.now()
    )
      return fallback("EXPIRED");
    if (!validGeminiReply(snapshot.reply, context))
      return fallback("INVALID_RESPONSE");
    const used = new Set<string>(
      snapshot.reply.paragraphs.flatMap((p: any) => p.sourceIds),
    );
    const refs = context.sources
      .filter((s) => used.has(s.id))
      .map(({ id, label, url }) => ({ id, label, url }));
    let answer = snapshot.reply.paragraphs
      .map(
        (p: any) =>
          p.text.trim() +
          " " +
          p.sourceIds
            .map((id: string) =>
              id.startsWith("W")
                ? "[" + id.slice(1) + "]"
                : "[Kho " + id.slice(1) + "]",
            )
            .join(" "),
      )
      .join("\n\n");
    if (refs.some((s) => s.id.startsWith("W")))
      answer +=
        "\n\nThông tin từ nguồn ngoài; chưa xác minh khả năng xem trên pj-Flim.";
    return {
      ...result,
      answer,
      ...(result.webSearch
        ? {
            webSearch: {
              ...result.webSearch,
              answerUsed: refs.some((s) => s.id.startsWith("W")),
            },
          }
        : {}),
      generation: {
        provider: "GEMINI",
        status: "GENERATED",
        model: snapshot.model,
        references: refs,
      },
    };
  }
}
