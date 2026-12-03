import { createHash } from "node:crypto";
import type { SearchItem } from "./search";
export type SemanticResult = {
  ranking: { id: string; score: number }[];
  available: boolean;
  cacheHit: boolean;
};
export class SemanticClient {
  private cache = new Map<
    string,
    { until: number; ranking: { id: string; score: number }[] }
  >();
  private pending = new Map<string, Promise<SemanticResult>>();
  constructor(
    private origin: string,
    private key: string,
    private enabled: boolean,
  ) {}
  async rank(items: SearchItem[], query: string): Promise<SemanticResult> {
    if (!this.enabled || !items.length || !query.trim())
      return { ranking: [], available: false, cacheHit: false };
    query = query.normalize("NFC").toLowerCase().trim();
    const documents = items.map((item) => ({
      id: item.id,
      text: [
        item.localized_title,
        item.original_title,
        ...(item.aliases ?? []),
        item.synopsis,
        ...(item.genres ?? []).map((g) => g.name),
        ...(item.credits ?? []).map((c) =>
          typeof c === "string" ? c : c.name,
        ),
      ]
        .filter(Boolean)
        .join(". ")
        .slice(0, 3000),
    }));
    const key = createHash("sha256")
      .update(JSON.stringify({ query, documents }))
      .digest("hex");
    const old = this.cache.get(key);
    if (old && old.until > Date.now())
      return { ranking: old.ranking, available: true, cacheHit: true };
    const wait = this.pending.get(key);
    if (wait) return wait;
    const job = (async () => {
      try {
        const url = new URL(this.origin);
        if (
          !["http:", "https:"].includes(url.protocol) ||
          url.username ||
          url.password ||
          url.search ||
          url.hash ||
          url.pathname !== "/"
        )
          throw Error("Invalid origin");
        const ranking: { id: string; score: number }[] = [];
        for (let start = 0; start < documents.length; start += 500) {
          const allowed = new Set(
            documents.slice(start, start + 500).map((d) => d.id),
          );
          const r = await fetch(url.origin + "/rank", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-Assistant-Service-Key": this.key,
            },
            body: JSON.stringify({
              query: query.slice(0, 500),
              documents: documents.slice(start, start + 500),
              limit: 80,
            }),
            signal: AbortSignal.timeout(12000),
            redirect: "error",
          });
          if (!r.ok) throw Error("Semantic unavailable");
          if (Number(r.headers.get("Content-Length") ?? 0) > 20000)
            throw Error("Invalid semantic response");
          const value = (await r.json()) as any;
          if (
            value.model !== "intfloat/multilingual-e5-small" ||
            value.revision !== "614241f622f53c4eeff9890bdc4f31cfecc418b3" ||
            !Array.isArray(value.ranking) ||
            value.ranking.length > 80
          )
            throw Error("Invalid embedding revision");
          const seen = new Set<string>();
          for (const entry of value.ranking) {
            if (
              !allowed.has(entry.id) ||
              seen.has(entry.id) ||
              typeof entry.score !== "number" ||
              !Number.isFinite(entry.score) ||
              entry.score < -1.001 ||
              entry.score > 1.001
            )
              throw Error("Invalid semantic result");
            seen.add(entry.id);
            ranking.push({ id: entry.id, score: entry.score });
          }
        }
        ranking.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
        const top = ranking.slice(0, 80);
        this.cache.set(key, { until: Date.now() + 60000, ranking: top });
        while (this.cache.size > 100)
          this.cache.delete(this.cache.keys().next().value!);
        return { ranking: top, available: true, cacheHit: false };
      } catch {
        return { ranking: [], available: false, cacheHit: false };
      }
    })();
    this.pending.set(key, job);
    try {
      return await job;
    } finally {
      this.pending.delete(key);
    }
  }
}
