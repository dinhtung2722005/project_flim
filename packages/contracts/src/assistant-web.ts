export type WebReference = {
  id: string;
  title: string;
  description: string;
  excerpt: string;
  url: string;
  revisionUrl: string;
  language: "vi" | "en";
  retrievedAt: string;
  updatedAt: string | null;
  availableOnPlatform: null;
  localTitleId: null;
};
export type WebSearchSnapshot = {
  provider: "WIKIPEDIA";
  policyVersion: "wikipedia-v1";
  status:
    "FOUND" | "EMPTY" | "UNAVAILABLE" | "SKIPPED" | "EXPIRED" | "DISABLED";
  reason?: string;
  retrievedAt: string;
  expiresAt: string;
  textHidden: boolean;
  answerUsed?: boolean;
  results: WebReference[];
};
export type WebQuery = { query: string; year?: number; kind?: string };
export function safeWikipediaUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 1500) return null;
  try {
    const u = new URL(value);
    if (
      u.protocol !== "https:" ||
      !["vi.wikipedia.org", "en.wikipedia.org"].includes(u.hostname) ||
      u.username ||
      u.password ||
      u.port ||
      u.hash
    )
      return null;
    if (u.pathname.startsWith("/wiki/") && u.pathname.length > 6 && !u.search)
      return u.href;
    if (u.pathname === "/w/index.php" && /^\?oldid=[1-9]\d*$/.test(u.search))
      return u.href;
  } catch {}
  return null;
}
