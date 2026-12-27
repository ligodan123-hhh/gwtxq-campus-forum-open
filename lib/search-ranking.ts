export const SEARCH_ALGORITHM_VERSION = "campus-search-v1";

export const DEFAULT_SEARCH_SYNONYMS: ReadonlyArray<{
  key: string;
  aliases: readonly string[];
  canonicalTarget: string;
}> = [
  { key: "second-teaching-building", aliases: ["二教", "第二教学楼"], canonicalTarget: "第二教学楼" },
  { key: "campus-help", aliases: ["校园互助", "即时互助", "帮忙"], canonicalTarget: "校园即时互助" },
  { key: "used-textbook", aliases: ["闲置教材", "二手教材", "旧教材"], canonicalTarget: "二手教材" },
  { key: "buddy", aliases: ["找搭子", "约搭子"], canonicalTarget: "寻找搭子" },
  { key: "password", aliases: ["改密码", "换密码"], canonicalTarget: "修改密码" },
  { key: "student-verification", aliases: ["学生认证", "校园认证"], canonicalTarget: "广外在校生认证" },
  { key: "umbrella-errand", aliases: ["送伞", "雨伞二教"], canonicalTarget: "帮忙送一把雨伞到二教" },
];

export type SearchMatchKind =
  | "exact_canonical"
  | "exact_alias"
  | "prefix"
  | "structured_field"
  | "substring"
  | "trigram";

export type SearchRankInput = {
  query: string;
  canonical: readonly string[];
  aliases?: readonly string[];
  structured?: readonly string[];
  createdAt?: string | Date | null;
  quality?: number;
  boost?: number;
};

export type SearchRank = {
  score: number;
  matchKind: SearchMatchKind;
  matchedValue: string;
  algorithmVersion: typeof SEARCH_ALGORITHM_VERSION;
};

export function normalizeSearchTerm(value: string) {
  return value
    .normalize("NFKC")
    .toLocaleLowerCase("zh-CN")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/[，。！？、；：“”‘’（）【】《》〈〉·…—~`!@#$%^&*()_+={}\[\]|\\:;"'<>,.?/-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function compactSearchTerm(value: string) {
  return normalizeSearchTerm(value).replace(/\s+/g, "");
}

function trigrams(value: string) {
  const normalized = `  ${compactSearchTerm(value)} `;
  const output = new Set<string>();
  for (let index = 0; index <= normalized.length - 3; index += 1) {
    output.add(normalized.slice(index, index + 3));
  }
  return output;
}

export function trigramSimilarity(left: string, right: string) {
  const leftSet = trigrams(left);
  const rightSet = trigrams(right);
  if (!leftSet.size || !rightSet.size) return 0;
  let overlap = 0;
  for (const item of leftSet) if (rightSet.has(item)) overlap += 1;
  return (2 * overlap) / (leftSet.size + rightSet.size);
}

function recencyAdjustment(value?: string | Date | null) {
  if (!value) return 0;
  const timestamp = value instanceof Date ? value.getTime() : Date.parse(value);
  if (!Number.isFinite(timestamp)) return 0;
  const ageDays = Math.max(0, (Date.now() - timestamp) / 86_400_000);
  return Math.max(0, 18 * Math.pow(0.5, ageDays / 30));
}

function clampBoost(value = 0) {
  return Math.max(-20, Math.min(20, Number.isFinite(value) ? value : 0));
}

/**
 * Query relevance is the dominant signal. Freshness, quality and operator
 * boosts are deliberately bounded tie-breakers and cannot outrank an exact
 * canonical/alias match.
 */
export function rankSearchCandidate(input: SearchRankInput): SearchRank | null {
  const query = compactSearchTerm(input.query);
  if (!query) return null;
  const canonical = input.canonical
    .map((value) => ({ raw: value, normalized: compactSearchTerm(value) }))
    .filter((item) => item.normalized);
  const aliases = (input.aliases ?? [])
    .map((value) => ({ raw: value, normalized: compactSearchTerm(value) }))
    .filter((item) => item.normalized);
  const structured = (input.structured ?? [])
    .map((value) => ({ raw: value, normalized: compactSearchTerm(value) }))
    .filter((item) => item.normalized);
  const candidates: Array<{
    base: number;
    kind: SearchMatchKind;
    value: string;
  }> = [];

  for (const item of canonical) {
    if (item.normalized === query)
      candidates.push({ base: 1000, kind: "exact_canonical", value: item.raw });
    else if (item.normalized.startsWith(query))
      candidates.push({ base: 820, kind: "prefix", value: item.raw });
    else if (item.normalized.includes(query))
      candidates.push({ base: 580, kind: "substring", value: item.raw });
  }
  for (const item of aliases) {
    if (item.normalized === query)
      candidates.push({ base: 940, kind: "exact_alias", value: item.raw });
    else if (item.normalized.startsWith(query))
      candidates.push({ base: 780, kind: "prefix", value: item.raw });
    else if (item.normalized.includes(query))
      candidates.push({ base: 560, kind: "substring", value: item.raw });
  }
  for (const item of structured) {
    if (item.normalized === query || item.normalized.startsWith(query))
      candidates.push({ base: 720, kind: "structured_field", value: item.raw });
    else if (item.normalized.includes(query))
      candidates.push({ base: 640, kind: "structured_field", value: item.raw });
  }

  if (!candidates.length) {
    const fuzzyPool = [...canonical, ...aliases, ...structured];
    const fuzzy = fuzzyPool
      .map((item) => ({ ...item, similarity: trigramSimilarity(item.normalized, query) }))
      .sort((left, right) => right.similarity - left.similarity)[0];
    if (!fuzzy || fuzzy.similarity < 0.28) return null;
    candidates.push({
      base: 400 + fuzzy.similarity * 120,
      kind: "trigram",
      value: fuzzy.raw,
    });
  }

  const winner = candidates.sort((left, right) => right.base - left.base)[0];
  const adjustment =
    recencyAdjustment(input.createdAt) +
    Math.max(0, Math.min(20, input.quality ?? 0)) +
    clampBoost(input.boost);
  return {
    score: Math.round((winner.base + adjustment) * 100) / 100,
    matchKind: winner.kind,
    matchedValue: winner.value,
    algorithmVersion: SEARCH_ALGORITHM_VERSION,
  };
}
