import { normalized } from "./search";
import { conversationTopic, stripConversationPrefix } from "./conversation";
export type SearchFilters = {
  kind?: string;
  year?: number;
  yearFrom?: number;
  yearTo?: number;
  genre?: string;
  genres?: string[];
  excludeGenres?: string[];
  country?: string;
  excludeCountries?: string[];
  excludeTitleIds?: string[];
  playableOnly?: boolean;
};
export type SearchState = { query: string; filters: SearchFilters };
export type FastPlan = {
  intent:
    | "SEARCH"
    | "DETAILS"
    | "FEEDBACK"
    | "EPISODES"
    | "SIMILAR"
    | "CLARIFY"
    | "HELP";
  query: string;
  filters: SearchFilters;
  titleId?: string;
  candidates?: string[];
  clarification?: string;
  conversational?: boolean;
};
const countries: [string, string[]][] = [
  ["KR", ["han quoc", "han"]],
  ["VN", ["viet nam", "viet"]],
  ["JP", ["nhat ban", "nhat"]],
  ["CN", ["trung quoc", "trung"]],
  ["US", ["hoa ky", "my"]],
  ["GB", ["anh quoc", "anh"]],
  ["TH", ["thai lan", "thai"]],
  ["IN", ["an do"]],
  ["FR", ["phap"]],
];
const synonyms: Record<string, string[]> = {
  action: ["hanh dong"],
  adventure: ["phieu luu"],
  animation: ["hoat hinh"],
  comedy: ["hai huoc", "hai"],
  drama: ["chinh kich", "tam ly"],
  horror: ["kinh di"],
  romance: ["lang man", "tinh cam"],
  thriller: ["giat gan"],
  "science fiction": ["khoa hoc vien tuong"],
  fantasy: ["ky ao"],
  family: ["gia dinh"],
};
const escape = (s: string) => s.replace(/[.*+?^$(){}|[\]\\]/g, "\\$&");
const unique = (a: string[]) => [...new Set(a)];
// Social turns are deterministic in every engine mode and retain movie context.
export function conversationPlan(
  message: string,
  filters: SearchFilters = {},
): FastPlan | null {
  const topic = conversationTopic(message);
  return topic
    ? {
        intent: "HELP",
        query: topic,
        filters: { ...filters },
        conversational: true,
      }
    : null;
}
export function searchPlan(
  message: string,
  forced: SearchFilters = {},
  previous?: SearchState,
  genres: { slug: string; name: string }[] = [],
  context?: string | null,
  candidates: string[] = [],
): FastPlan | null {
  const social = conversationPlan(message, forced);
  if (social) return social;
  let q = normalized(stripConversationPrefix(message)),
    rest = q;
  const filters: SearchFilters = { ...forced };
  const ordinal =
    /\b(?:phim|lua chon|cai)\s+(?:(?:thu|so)\s+(nhat|mot|hai|ba|tu|bon|nam|sau|bay|tam|chin|muoi|\d{1,2})|(dau tien|cuoi cung|dau|cuoi)|(\d{1,2}))\b/.exec(
      q,
    );
  const reference = /\b(phim nay|phim do|bo nay|bo do|phim da chon)\b/.test(q),
    similar = /\b(tuong tu|giong phim|cung the loai)\b/.test(q);
  const quoted = /["“]([^"”]{1,200})["”]/.exec(message);
  if (quoted)
    return { intent: "SEARCH", query: normalized(quoted[1]), filters };
  const newNamed =
    /^(tim(?: cho toi)? phim|toi muon (tim|xem) phim)\b/.test(q) &&
    !reference &&
    !similar &&
    !/\b(?:phim|lua chon)\s+(thu|so|dau|cuoi)\b/.test(q);
  let titleId = context ?? undefined;
  if (ordinal && !newNamed) {
    const word = ordinal[1] ?? ordinal[2] ?? ordinal[3],
      words: Record<string, number> = {
        nhat: 0,
        mot: 0,
        hai: 1,
        ba: 2,
        tu: 3,
        bon: 3,
        nam: 4,
        sau: 5,
        bay: 6,
        tam: 7,
        chin: 8,
        muoi: 9,
        "dau tien": 0,
        dau: 0,
        "cuoi cung": candidates.length - 1,
        cuoi: candidates.length - 1,
      },
      n = words[word] ?? Number(word) - 1;
    if (!Number.isInteger(n) || n < 0 || n >= candidates.length)
      return {
        intent: "CLARIFY",
        query: "",
        filters,
        candidates,
        clarification:
          "Số thứ tự chưa có trong danh sách. Hãy chọn một phim đang hiển thị.",
      };
    titleId = candidates[n];
  }
  const refinement =
    !!previous &&
    !newNamed &&
    /\b(chi (lay|tim|giu)|bo phim|loai phim|khong lay|giu (the loai|bo loc)|doi nam|them dieu kien|loc lai)\b/.test(
      q,
    );
  if (refinement) Object.assign(filters, { ...previous!.filters, ...forced });
  if (refinement && /\b(doi nam|nam)\s+\d{4}\b/.test(q)) {
    delete filters.year;
    delete filters.yearFrom;
    delete filters.yearTo;
  }
  const consume = (s: string) => {
    rest = rest.replace(new RegExp(escape(s), "g"), " ");
  };
  const setYear = (key: "year" | "yearFrom" | "yearTo", n: number) => {
    if (forced[key] === undefined) filters[key] = n;
  };
  const between =
    /\b(?:tu|trong khoang)\s+(\d{4})\s+(?:den|toi)\s+(\d{4})\b/.exec(q);
  if (between) {
    setYear("yearFrom", Number(between[1]));
    setYear("yearTo", Number(between[2]));
    consume(between[0]);
  }
  for (const [pattern, key, delta] of [
    [/\b(?:sau nam|sau)\s+(\d{4})\b/, "yearFrom", 1],
    [/\b(?:tu nam|ke tu nam)\s+(\d{4})\b/, "yearFrom", 0],
    [/\b(?:truoc nam|truoc)\s+(\d{4})\b/, "yearTo", -1],
    [/\b(?:den nam|toi nam)\s+(\d{4})\b/, "yearTo", 0],
  ] as const) {
    const m = pattern.exec(q);
    if (m) {
      setYear(key, Number(m[1]) + delta);
      consume(m[0]);
    }
  }
  const exact =
    /\b(?:doi nam|nam phat hanh|phat hanh nam|nam)\s+(\d{4})\b/.exec(rest);
  if (exact) {
    setYear("year", Number(exact[1]));
    consume(exact[0]);
  }
  if (
    [filters.year, filters.yearFrom, filters.yearTo].some(
      (v) => v !== undefined && (v < 1880 || v > 2200),
    ) ||
    (filters.yearFrom !== undefined &&
      filters.yearTo !== undefined &&
      filters.yearFrom > filters.yearTo) ||
    (filters.year !== undefined &&
      ((filters.yearFrom !== undefined && filters.year < filters.yearFrom) ||
        (filters.yearTo !== undefined && filters.year > filters.yearTo)))
  )
    return {
      intent: "CLARIFY",
      query: "",
      filters: { ...forced },
      clarification:
        "Điều kiện năm đang mâu thuẫn hoặc ngoài 1880–2200. Hãy đổi hoặc xóa bộ lọc.",
    };
  if (/\bphim bo\b/.test(q) && !forced.kind) filters.kind = "SERIES";
  if (/\bphim le\b/.test(q) && !forced.kind) filters.kind = "MOVIE";
  const negative = (prefix: string) =>
    /\b(khong|tru|bo|loai|khong lay|khong phai)(?: phim)?\s*$/.test(prefix);
  for (const [code, labels] of countries)
    for (const label of labels) {
      const m = new RegExp(
        "\\b(?:phim (?:bo |le )?|cua |quoc gia )(" + escape(label) + ")\\b",
      ).exec(rest);
      if (!m) continue;
      if (negative(rest.slice(0, m.index)))
        filters.excludeCountries = unique([
          ...(filters.excludeCountries ?? []),
          code,
        ]);
      else if (!forced.country) filters.country = code;
      consume(m[0]);
      break;
    }
  if (!ordinal || newNamed)
    for (const genre of genres)
      for (const form of unique([
        normalized(genre.name),
        normalized(genre.slug),
        ...(synonyms[normalized(genre.slug)] ?? []),
      ])
        .filter(Boolean)
        .sort((a, b) => b.length - a.length)) {
        const m = new RegExp("\\b" + escape(form) + "\\b").exec(rest);
        if (!m) continue;
        if (negative(rest.slice(0, m.index)))
          filters.excludeGenres = unique([
            ...(filters.excludeGenres ?? []),
            genre.slug,
          ]);
        else filters.genres = unique([...(filters.genres ?? []), genre.slug]);
        consume(m[0]);
        break;
      }
  if (
    /\b(dang xem duoc|co video|xem ngay|phat duoc)\b/.test(q) &&
    !/\b(khong|chua)\s+(co video|xem duoc|phat duoc)\b/.test(q)
  )
    filters.playableOnly = true;
  if (refinement && /\b(bo|loai|khong lay) phim (nay|do)\b/.test(q)) {
    if (!titleId)
      return {
        intent: "CLARIFY",
        query: previous!.query,
        filters,
        candidates,
        clarification: "Hãy chọn phim muốn loại khỏi kết quả.",
      };
    filters.excludeTitleIds = unique([
      ...(filters.excludeTitleIds ?? []),
      titleId,
    ]).slice(-20);
  }
  if (
    (filters.genres?.length ?? 0) > 10 ||
    (filters.excludeGenres?.length ?? 0) > 10
  )
    return {
      intent: "CLARIFY",
      query: "",
      filters: { ...forced },
      clarification:
        "Mỗi điều kiện chỉ nhận tối đa 10 thể loại. Hãy thu gọn yêu cầu.",
    };
  if (
    (reference || similar || (ordinal && !newNamed)) &&
    !titleId &&
    !refinement
  )
    return { intent: "CLARIFY", query: "", filters, candidates };
  if (similar && titleId)
    return { intent: "SIMILAR", query: "", filters, titleId };
  if (titleId && !newNamed && !refinement) {
    if (/\b(imdb|metacritic|metascore|diem|review|danh gia|nhan xet)\b/.test(q))
      return { intent: "FEEDBACK", query: "", filters, titleId };
    if (/\b(tap|mua|episode|season|thoi luong)\b/.test(q))
      return { intent: "EPISODES", query: "", filters, titleId };
    if (
      reference ||
      ordinal ||
      /^(noi dung|dien vien|dao dien|the loai|nam nao)\b/.test(q)
    )
      return { intent: "DETAILS", query: "", filters, titleId };
  }
  if (
    /\b(doi chat luong|do phan giai|dang nhap|dang ky|mat khau|cach luu|bao loi video|lam sao luu|cach (?:luu phim|xem tiep|dung thu vien)|huong dan|video loi|tai cham)\b/.test(
      q,
    )
  )
    return { intent: "HELP", query: q.slice(0, 300), filters };
  if (/\b(hoac|ngan hon|diem tren)\b/.test(q)) return null;
  rest = rest
    .replace(
      /\b(phim bo|phim le|toi muon|tim cho toi|tim phim|danh sach phim|co phim nao|liet ke|trong kho|tren website|tren web|dang xem duoc|co video|xem ngay|phat duoc|nam phat hanh|phat hanh|chi lay|chi tim|chi giu|giu the loai|giu bo loc|doi nam|them dieu kien|loc lai|bo phim nay|bo phim do|loai phim nay|loai phim do|toi da \d+|cac|nhung|boi|khong lay|khong phai|khong|tru|loai|chi|phim|tim|toi|muon|xem|cho|giup|ve|the loai|quoc gia|va|thi|co|nao|duoc)\b/g,
      " ",
    )
    .replace(/\s+/g, " ")
    .trim();
  if (refinement) return { intent: "SEARCH", query: previous!.query, filters };
  if (/\b(imdb|metacritic|metascore|review|danh gia|nhan xet|diem)\b/.test(q)) {
    rest = rest
      .replace(
        /\b(imdb|metacritic|metascore|review|danh gia|nhan xet|diem|cua|bao nhieu|doc)\b/g,
        " ",
      )
      .trim();
    return rest
      ? { intent: "FEEDBACK", query: rest.slice(0, 300), filters }
      : { intent: "CLARIFY", query: "", filters, candidates };
  }
  if (
    newNamed ||
    Object.keys(filters).length > 0 ||
    /\b(phim|tim|goi y|de xuat|co trong kho)\b/.test(q)
  )
    return { intent: "SEARCH", query: rest.slice(0, 300), filters };
  return null;
}
