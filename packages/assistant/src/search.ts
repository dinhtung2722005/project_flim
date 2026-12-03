export function normalized(value: string) {
  return value
    .toLowerCase()
    .replaceAll("đ", "d")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
const stop = new Set(
  "toi minh ban cho hay tim co nao khong cac nhung mot muon xem duoc dang trong kho phim voi va la ve gi the nao nay".split(
    " ",
  ),
);
export function terms(value: string) {
  return [
    ...new Set(
      normalized(value)
        .split(" ")
        .filter((x) => x.length > 1 && !stop.has(x)),
    ),
  ].slice(0, 30);
}
export type SearchItem = {
  id: string;
  localized_title: string;
  original_title?: string;
  normalized_title?: string;
  synopsis?: string;
  aliases?: string[];
  genres?: { slug: string; name: string }[];
  credits?: (string | { name: string; role: string })[];
  release_year?: number;
};
export function rankCatalog<T extends SearchItem>(
  items: T[],
  query: string,
  limit: number,
) {
  const phrase = normalized(query),
    tokens = terms(query);
  if (!tokens.length)
    return phrase && phrase.length > 0 && items.length > 0
      ? []
      : items.slice(0, limit);
  return items
    .map((item) => {
      const names = normalized(
        [
          item.localized_title,
          item.original_title,
          ...(item.aliases ?? []),
        ].join(" "),
      );
      const metadata = normalized(
        [
          item.synopsis,
          ...(item.genres?.map((g) => g.name + " " + g.slug) ?? []),
          ...(item.credits?.map((c) => (typeof c === "string" ? c : c.name)) ??
            []),
        ].join(" "),
      );
      const exact = phrase.length > 1 && names.includes(phrase) ? 12 : 0;
      const hits = tokens.reduce(
        (n, t) => n + (names.includes(t) ? 4 : metadata.includes(t) ? 1 : 0),
        0,
      );
      return { item, score: exact + hits };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.item.id.localeCompare(b.item.id))
    .slice(0, limit)
    .map((x) => x.item);
}
/** Public metadata similarity baseline; eligibility and filters apply before ranking. */
export function rankSimilarCatalog<T extends SearchItem>(
  items: T[],
  seed: SearchItem,
  limit: number,
) {
  const genreSet = (item: SearchItem) =>
    new Set(item.genres?.map((g) => g.slug) ?? []);
  const peopleSet = (item: SearchItem) =>
    new Set(
      item.credits?.map((c) =>
        normalized(typeof c === "string" ? c : c.name),
      ) ?? [],
    );
  const overlap = (a: Set<string>, b: Set<string>) => {
    const shared = [...a].filter((x) => b.has(x)).length;
    return { shared, ratio: shared / Math.max(1, new Set([...a, ...b]).size) };
  };
  const seedGenres = genreSet(seed),
    seedPeople = peopleSet(seed);
  return items
    .filter((item) => item.id !== seed.id)
    .map((item) => {
      const genres = overlap(seedGenres, genreSet(item)),
        people = overlap(seedPeople, peopleSet(item));
      const year =
        seed.release_year && item.release_year
          ? 1 / (1 + Math.abs(seed.release_year - item.release_year))
          : 0;
      return {
        item,
        eligible: genres.shared > 0 || people.shared > 0,
        score: 0.75 * genres.ratio + 0.2 * people.ratio + 0.05 * year,
      };
    })
    .filter((x) => x.eligible)
    .sort((a, b) => b.score - a.score || a.item.id.localeCompare(b.item.id))
    .slice(0, limit)
    .map((x) => x.item);
}

export function editDistance(a: string, b: string) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i),
    previous: number[] | undefined;
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(
        next[j - 1] + 1,
        row[j] + 1,
        row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        next[j] = Math.min(next[j], previous![j - 2] + 1);
    }
    previous = row;
    row = next;
  }
  return row[b.length];
}
export function lexicalMatches<T extends SearchItem>(
  items: T[],
  query: string,
) {
  const q = normalized(query),
    tokens = terms(query);
  if (!q) return items.map((item) => ({ item, score: 0, reason: "BROWSE" }));
  if (!tokens.length) return [];
  return items
    .map((item) => {
      const names = [
        item.localized_title,
        item.original_title,
        ...(item.aliases ?? []),
      ]
        .filter((s): s is string => !!s)
        .map(normalized);
      const exact = names.some((n) => n === q),
        phrase = q.length > 2 && names.some((n) => n.includes(q));
      const words = new Set(names.flatMap((n) => n.split(" ")));
      const metadata = new Set(
        normalized(
          [
            item.synopsis,
            ...(item.genres ?? []).map((g) => g.name + " " + g.slug),
            ...(item.credits ?? []).map((c) =>
              typeof c === "string" ? c : c.name,
            ),
          ].join(" "),
        ).split(" "),
      );
      let fuzzy = 0;
      if (q.length >= 4 && q.length <= 100)
        for (const name of names) {
          const compact = q.replaceAll(" ", ""),
            other = name.replaceAll(" ", "");
          fuzzy = Math.max(
            fuzzy,
            1 -
              editDistance(compact, other) /
                Math.max(compact.length, other.length, 1),
          );
          const nt = name.split(" ");
          if (tokens.length <= nt.length) {
            const score =
              tokens.reduce(
                (n, t) =>
                  n +
                  Math.max(
                    ...nt.map(
                      (w) =>
                        1 -
                        editDistance(t, w) / Math.max(t.length, w.length, 1),
                    ),
                  ),
                0,
              ) / tokens.length;
            fuzzy = Math.max(fuzzy, score);
          }
        }
      const n = tokens.filter((t) => words.has(t)).length,
        m = tokens.filter((t) => metadata.has(t)).length;
      const typo = q.length >= 4 && fuzzy >= 0.72;
      const eligible =
        exact ||
        phrase ||
        typo ||
        n / tokens.length >= 0.6 ||
        m / tokens.length >= (tokens.length >= 3 ? 0.4 : 0.6);
      return {
        item,
        score: eligible
          ? (exact ? 100 : phrase ? 50 : typo ? 20 * fuzzy : 0) + 4 * n + m
          : 0,
        reason: exact ? "EXACT" : phrase ? "TITLE" : typo ? "FUZZY" : "KEYWORD",
      };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.item.id.localeCompare(b.item.id));
}
export function fuseSearch<T extends SearchItem>(
  items: T[],
  query: string,
  semantic: { id: string; score: number }[],
  limit: number,
) {
  const lexical = lexicalMatches(items, query),
    scores = new Map<string, number>();
  const semanticRank = semantic.filter(
    (x) => Number.isFinite(x.score) && x.score >= 0.78,
  );
  for (const ranking of [
    lexical.map((x) => x.item.id),
    semanticRank.map((x) => x.id),
  ])
    ranking.forEach((id, n) =>
      scores.set(id, (scores.get(id) ?? 0) + 1 / (60 + n + 1)),
    );
  const exact = new Set(
    lexical.filter((x) => x.reason === "EXACT").map((x) => x.item.id),
  );
  return items
    .filter((i) => scores.has(i.id))
    .sort(
      (a, b) =>
        Number(exact.has(b.id)) - Number(exact.has(a.id)) ||
        scores.get(b.id)! - scores.get(a.id)! ||
        a.id.localeCompare(b.id),
    )
    .slice(0, limit);
}
