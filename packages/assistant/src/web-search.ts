import { createHash } from "node:crypto";
import { normalized, terms } from "./search";

import {
  safeWikipediaUrl,
  type WebReference,
  type WebSearchSnapshot,
  type WebQuery,
} from "../../contracts/src/assistant-web";
export {
  safeWikipediaUrl,
  type WebReference,
  type WebSearchSnapshot,
} from "../../contracts/src/assistant-web";
const POLICY = "wikipedia-v1";
const USER_AGENT =
  "pj-FlimAssistant/0.1 (https://github.com/dinhtung2722005/project_flim)";
const text = (v: unknown, n: number) =>
  typeof v === "string"
    ? v
        .replace(/<[^>]*>/g, "")
        .replace(/[\u0000-\u001f\u007f]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, n)
    : "";
export function webSnapshot(
  status: WebSearchSnapshot["status"],
  hidden: boolean,
  reason?: string,
  now = Date.now(),
): WebSearchSnapshot {
  return {
    provider: "WIKIPEDIA",
    policyVersion: POLICY,
    status,
    ...(reason ? { reason } : {}),
    retrievedAt: new Date(now).toISOString(),
    expiresAt: new Date(
      now + (status === "FOUND" ? 900000 : 60000),
    ).toISOString(),
    textHidden: hidden,
    results: [],
  };
}
// Only a minimal movie query may leave the server; never send the chat transcript.
export function safeMovieQuery(value: unknown): string | null {
  if (
    typeof value !== "string" ||
    value.length > 120 ||
    /[@/\\\r\n]|\d{8,}/.test(value)
  )
    return null;
  if (
    /\b(password|secret|token|email|api key|mat khau|dia chi|dien thoai|lich su|tai khoan)\b/.test(
      normalized(value),
    )
  )
    return null;
  const query = value
    .normalize("NFC")
    .replace(/[^\p{L}\p{N} '\-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return query.length >= 2 &&
    query.split(" ").length <= 12 &&
    /\p{L}/u.test(query)
    ? query
    : null;
}
export function sensitiveWebMessage(message: string) {
  return (
    /https?:|@|\d{8,}/i.test(message) ||
    /\b(password|secret|token|email|api key|mat khau|dia chi|dien thoai|lich su|tai khoan|sdt)\b/.test(
      normalized(message),
    )
  );
}

export class WikipediaSearchClient {
  private cache = new Map<string, WebSearchSnapshot>();
  private active = 0;
  private used = 0;
  private day = "";
  constructor(
    private readonly fetcher: typeof fetch = fetch,
    private readonly clock: () => number = Date.now,
  ) {}
  async search(input: WebQuery, hidden: boolean): Promise<WebSearchSnapshot> {
    const query = safeMovieQuery(input.query);
    if (!query)
      return webSnapshot("SKIPPED", hidden, "UNSAFE_QUERY", this.clock());
    const key = JSON.stringify([
      POLICY,
      query,
      input.year ?? null,
      input.kind ?? null,
      hidden,
    ]);
    const cached = this.cache.get(key);
    if (cached && Date.parse(cached.expiresAt) > this.clock())
      return structuredClone(cached);
    if (this.active >= 2)
      return webSnapshot("UNAVAILABLE", hidden, "BUSY", this.clock());
    this.active++;
    let failed = false;
    try {
      for (const language of ["vi", "en"] as const) {
        const day = new Date(this.clock()).toISOString().slice(0, 10);
        if (day !== this.day) {
          this.day = day;
          this.used = 0;
        }
        if (this.used >= 200)
          return webSnapshot("UNAVAILABLE", hidden, "BUDGET", this.clock());
        this.used++;
        try {
          const results = await this.lookup(query, input, hidden, language);
          if (results.length) {
            const result = {
              ...webSnapshot("FOUND", hidden, undefined, this.clock()),
              results,
            };
            this.remember(key, result);
            return structuredClone(result);
          }
        } catch {
          failed = true;
          break;
        }
      }
      const result = webSnapshot(
        failed ? "UNAVAILABLE" : "EMPTY",
        hidden,
        failed ? "PROVIDER_ERROR" : undefined,
        this.clock(),
      );
      if (!failed) this.remember(key, result);
      return result;
    } finally {
      this.active--;
    }
  }
  private remember(key: string, value: WebSearchSnapshot) {
    this.cache.delete(key);
    this.cache.set(key, value);
    while (this.cache.size > 100)
      this.cache.delete(this.cache.keys().next().value!);
  }
  private async lookup(
    query: string,
    input: WebQuery,
    hidden: boolean,
    language: "vi" | "en",
  ) {
    const url = new URL("https://" + language + ".wikipedia.org/w/api.php");
    const search = query.replace(/['-]/g, " ").replace(/\s+/g, " ").trim();
    const params: Record<string, string> = {
      action: "query",
      format: "json",
      formatversion: "2",
      generator: "search",
      gsrsearch:
        'intitle:"' +
        search +
        '" ' +
        (input.year ? input.year + " " : "") +
        (language === "vi" ? "phim" : "film"),
      gsrlimit: "3",
      gsrnamespace: "0",
      prop:
        "info|pageprops|revisions|description" + (hidden ? "" : "|extracts"),
      ppprop: "disambiguation",
      inprop: "url",
      rvprop: "ids|timestamp",
      maxlag: "5",
    };
    if (!hidden)
      Object.assign(params, {
        exintro: "1",
        explaintext: "1",
        exchars: "700",
        exlimit: "3",
      });
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    // Fixed HTTPS origins only. No redirects, cookies, arbitrary URL tool or browser credentials.
    const response = await this.fetcher(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      redirect: "error",
      credentials: "omit",
      signal: AbortSignal.timeout(4500),
    });
    if (
      !response.ok ||
      !response.headers.get("content-type")?.includes("application/json")
    ) {
      await response.body?.cancel();
      throw new Error("PROVIDER_UNAVAILABLE");
    }
    if (Number(response.headers.get("content-length") ?? 0) > 131072) {
      await response.body?.cancel();
      throw new Error("RESPONSE_TOO_LARGE");
    }
    const reader = response.body?.getReader();
    if (!reader) throw new Error("EMPTY_BODY");
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 131072) throw new Error("RESPONSE_TOO_LARGE");
        chunks.push(value);
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
    const data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (
      data.error ||
      data.warnings ||
      (data.query?.pages !== undefined && !Array.isArray(data.query.pages))
    )
      throw new Error("INVALID_PROVIDER_DATA");
    const results: WebReference[] = [];
    const wanted = terms(query);
    for (const page of (data.query?.pages ?? []).slice(0, 3)) {
      if (
        page.ns !== 0 ||
        !Number.isSafeInteger(page.pageid) ||
        page.pageid <= 0 ||
        Object.hasOwn(page.pageprops ?? {}, "disambiguation")
      )
        continue;
      const title = text(page.title, 200),
        description = text(page.description, 300);
      const n = normalized(description);
      if (
        !title ||
        !/\b(film|phim|television series|tv series)\b/.test(n) ||
        /\b(soundtrack|score|album|song|single|novel|game|episode|character|tro choi|tieu thuyet|nhac phim)\b/.test(
          n,
        )
      )
        continue;
      if (
        input.kind === "SERIES" &&
        !/\b(series|truyen hinh|dai tap)\b/.test(n)
      )
        continue;
      if (
        input.kind === "MOVIE" &&
        /\b(television series|tv series|phim truyen hinh|dai tap)\b/.test(n)
      )
        continue;
      if (
        input.year &&
        !new RegExp("\\b" + input.year + "\\b").test(title + " " + description)
      )
        continue;
      const titleTokens = new Set(terms(title));
      if (!wanted.length || wanted.some((t) => !titleTokens.has(t))) continue;
      const revision = page.revisions?.[0];
      if (!Number.isSafeInteger(revision?.revid) || revision.revid <= 0)
        continue;
      const source =
        "https://" +
        language +
        ".wikipedia.org/wiki/" +
        encodeURIComponent(title.replaceAll(" ", "_"));
      const revisionUrl =
        "https://" +
        language +
        ".wikipedia.org/w/index.php?oldid=" +
        revision.revid;
      if (!safeWikipediaUrl(source)) continue;
      results.push({
        id:
          "web-" +
          createHash("sha256")
            .update(language + ":" + page.pageid + ":" + revision.revid)
            .digest("hex")
            .slice(0, 24),
        title,
        description,
        excerpt: hidden ? "" : text(page.extract, 700),
        url: source,
        revisionUrl,
        language,
        retrievedAt: new Date(this.clock()).toISOString(),
        updatedAt:
          typeof revision.timestamp === "string" &&
          Number.isFinite(Date.parse(revision.timestamp))
            ? new Date(revision.timestamp).toISOString()
            : null,
        availableOnPlatform: null,
        localTitleId: null,
      });
    }
    return results;
  }
}
