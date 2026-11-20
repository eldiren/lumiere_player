// Relevance ranking for library search, modelled on Meilisearch's ranking pipeline
// (https://www.meilisearch.com/docs/learn/relevancy/ranking_rules).
//
// Mongo's $text search is only used to *retrieve* candidates: its textScore weights
// every string in the document equally and stems/drops stopwords ("why" vanishes),
// so a long description that repeats "games" outranks a title that reads
// "Why 3D Games ...". Candidates are re-ranked here with Meilisearch's default rules,
// applied as a bucket sort (each rule only breaks ties left by the previous one):
//
//   1. words      – more query terms matched ranks higher
//   2. typo       – fewer typos ranks higher
//   3. proximity  – matched terms closer together (and in query order) rank higher
//   4. attribute  – matches in more important fields (name > artist/album > tags > …)
//                   and earlier in that field rank higher
//   5. exactness  – a field equal to / starting with the query, then more exact
//                   (non-typo, non-prefix) word matches, rank higher
//
// Matching also follows Meilisearch: the last query term matches as a prefix
// ("Why 3D Ga" finds "Games"), typo tolerance is 0 typos for terms under 5 chars,
// 1 for 5–8 and 2 for 9+, and a typo on the first letter counts double.

import type { Media } from "$lib/server/models/Media";

const FUZZY_ALPHABET = "abcdefghijklmnopqrstuvwxyz".split("");

// Meilisearch's default `minWordSizeForTypos`.
const ONE_TYPO_LEN = 5;
const TWO_TYPOS_LEN = 9;

// Meilisearch caps the distance between two words at 7; terms in different
// fields (or not found together) get the maximum.
const MAX_PROXIMITY = 7;

// Occurrences of a term considered when computing proximity, so a description
// repeating a word hundreds of times can't blow up the DP.
const MAX_OCCURRENCES = 32;

// Searchable fields in ranking order (Meilisearch's `searchableAttributes`).
const FIELD_RANK = {
  name: 0,
  primaryMeta: 1,
  tags: 2,
  otherMeta: 3,
  description: 4,
  bookmarks: 5
} as const;

const PRIMARY_META = new Set(["artist", "album", "albumArtist", "composer"]);

// Metadata that is either not human text (paths, ids, counters) or would
// duplicate other fields (location is built from artist/album/name).
const IGNORED_META = new Set([
  "location",
  "kind",
  "subtitle",
  "youtubeID",
  "playDate",
  "playCount",
  "size",
  "totalTime",
  "artwork"
]);

// Lowercase, strip diacritics and apostrophes ("Beyoncé" → "beyonce",
// "Don't" → "dont"), then split on anything that isn't a letter or digit.
export const tokenize = (text: string): string[] =>
  text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

const allowedTypos = (term: string) =>
  term.length >= TWO_TYPOS_LEN ? 2 : term.length >= ONE_TYPO_LEN ? 1 : 0;

// Optimal-string-alignment (Damerau-Levenshtein with adjacent transpositions)
// distance, giving up as soon as it must exceed `max`.
const boundedDistance = (a: string, b: string, max: number): number => {
  if (Math.abs(a.length - b.length) > max) return max + 1;

  let prevPrev = new Array<number>(b.length + 1).fill(0);
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);

  for (let i = 1; i <= a.length; i++) {
    const cur = new Array<number>(b.length + 1);
    cur[0] = i;
    let rowMin = cur[0];

    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        v = Math.min(v, prevPrev[j - 2] + 1);
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }

    if (rowMin > max) return max + 1;
    prevPrev = prev;
    prev = cur;
  }

  return prev[b.length];
};

type WordMatch = { typos: number; exact: boolean };

const matchWord = (term: string, word: string, isLast: boolean): WordMatch | null => {
  if (word === term) return { typos: 0, exact: true };
  if (isLast && word.startsWith(term)) return { typos: 0, exact: false };

  const max = allowedTypos(term);
  if (!max) return null;

  // A typo on the first letter is far less likely to be a real typo, so
  // Meilisearch counts it as two.
  const typos = boundedDistance(term, word, max) + (term[0] !== word[0] ? 1 : 0);
  return typos <= max ? { typos, exact: false } : null;
};

type Field = { rank: number; words: string[] };

const toText = (v: unknown): string =>
  Array.isArray(v) ? v.map(toText).join(" ") : typeof v === "string" ? v : "";

const searchableFields = (
  m: Pick<Media, "name" | "tags" | "metadata" | "description" | "bookmarks">
) => {
  const fields: Field[] = [];
  const push = (rank: number, text: unknown) => {
    const words = tokenize(toText(text));
    if (words.length) fields.push({ rank, words });
  };

  push(FIELD_RANK.name, m.name);
  for (const meta of m.metadata ?? []) {
    if (IGNORED_META.has(meta.name)) continue;
    push(PRIMARY_META.has(meta.name) ? FIELD_RANK.primaryMeta : FIELD_RANK.otherMeta, meta.value);
  }
  // Each tag / bookmark is its own field instance so words from neighbouring
  // tags don't look adjacent for the proximity rule.
  for (const tag of m.tags ?? []) push(FIELD_RANK.tags, tag);
  push(FIELD_RANK.description, m.description);
  for (const b of m.bookmarks ?? []) push(FIELD_RANK.bookmarks, b.note);

  return fields;
};

type Occurrence = { field: number; rank: number; pos: number; typos: number; exact: boolean };

// Ranking key; compared lexicographically, lower is better.
type Score = number[];

const proximityCost = (a: Occurrence, b: Occurrence) => {
  if (a.field !== b.field) return MAX_PROXIMITY;
  const d = b.pos - a.pos;
  // Out-of-order terms cost one more than in-order ones (Meilisearch does the same).
  return Math.min(d > 0 ? d : -d + 1, MAX_PROXIMITY);
};

// Minimum total proximity over the terms' occurrences, kept in query order.
const minProximity = (occs: Occurrence[][]) => {
  if (occs.length < 2) return 0;

  let best = occs[0].map(() => 0);
  for (let t = 1; t < occs.length; t++) {
    best = occs[t].map((cur) =>
      Math.min(...occs[t - 1].map((prev, i) => best[i] + proximityCost(prev, cur)))
    );
  }
  return Math.min(...best);
};

const scoreDocument = (
  fields: Field[],
  terms: string[],
  queryJoined: string,
  match: (termIdx: number, word: string) => WordMatch | null
): Score | null => {
  const termOccs: Occurrence[][] = terms.map(() => []);

  fields.forEach((f, fi) =>
    f.words.forEach((w, pos) => {
      for (let t = 0; t < terms.length; t++) {
        const m = match(t, w);
        if (m) termOccs[t].push({ field: fi, rank: f.rank, pos, ...m });
      }
    })
  );

  // Keep only each term's best-typo occurrences (a term matched exactly
  // somewhere shouldn't be scored on a typo match elsewhere).
  const matched: Occurrence[][] = [];
  for (const occs of termOccs) {
    if (!occs.length) continue;
    const minTypos = Math.min(...occs.map((o) => o.typos));
    matched.push(
      occs
        .filter((o) => o.typos === minTypos)
        .sort((a, b) => a.rank - b.rank || a.pos - b.pos)
        .slice(0, MAX_OCCURRENCES)
    );
  }

  if (!matched.length) return null;

  const words = matched.length;
  const typos = matched.reduce((s, o) => s + o[0].typos, 0);
  const proximity = minProximity(matched);
  // Occurrences are sorted by (rank, pos), so o[0] is each term's best placement.
  const attrRank = matched.reduce((s, o) => s + o[0].rank, 0);
  const attrPos = matched.reduce((s, o) => s + o[0].pos, 0);
  const exactWords = matched.filter((o) => o.some((x) => x.exact)).length;

  let fieldExact = 0;
  for (const f of fields) {
    const joined = f.words.join(" ");
    if (joined === queryJoined) {
      fieldExact = 2;
      break;
    }
    if (joined.startsWith(queryJoined)) fieldExact = 1;
  }

  return [-words, typos, proximity, attrRank, attrPos, -fieldExact, -exactWords];
};

type Rankable = Pick<Media, "name" | "tags" | "metadata" | "description" | "bookmarks">;

// Rank `docs` against `query`, dropping documents that match no term. The sort is
// stable, so ties keep their incoming (retrieval) order.
export const rankDocuments = <T extends Rankable>(docs: T[], query: string): T[] => {
  const terms = tokenize(query);
  if (!terms.length) return docs;

  const queryJoined = terms.join(" ");
  // Memoise term↔word matching: the vocabulary across candidates is far smaller
  // than the total word count, and edit distance is the expensive part.
  const cache = terms.map(() => new Map<string, WordMatch | null>());
  const match = (t: number, word: string) => {
    let m = cache[t].get(word);
    if (m === undefined) {
      m = matchWord(terms[t], word, t === terms.length - 1);
      cache[t].set(word, m);
    }
    return m;
  };

  const scored: { doc: T; score: Score }[] = [];
  for (const doc of docs) {
    const score = scoreDocument(searchableFields(doc), terms, queryJoined, match);
    if (score) scored.push({ doc, score });
  }

  scored.sort((a, b) => {
    for (let i = 0; i < a.score.length; i++) {
      if (a.score[i] !== b.score[i]) return a.score[i] - b.score[i];
    }
    return 0;
  });

  return scored.map((s) => s.doc);
};

// Every string within one edit of `term` (deletions, transpositions, replacements,
// insertions). Mongo's $text has no typo tolerance, so retrieval approximates it by
// OR-ing these in; rankDocuments() then decides whether they really match.
const editVariants = (term: string): string[] => {
  const variants = new Set<string>();

  for (let i = 0; i <= term.length; i++) {
    const left = term.slice(0, i);
    const right = term.slice(i);

    if (right) variants.add(left + right.slice(1));
    if (right.length > 1) variants.add(left + right[1] + right[0] + right.slice(2));

    for (const c of FUZZY_ALPHABET) {
      if (right) variants.add(left + c + right.slice(1));
      variants.add(left + c + right);
    }
  }

  variants.delete(term);
  return [...variants];
};

// Typo-tolerant $text search string. Only terms long enough to allow a typo
// (same threshold as the ranker) are expanded.
export const buildFuzzyQuery = (query: string): string => {
  const out = new Set<string>();

  for (const term of tokenize(query)) {
    out.add(term);
    if (allowedTypos(term)) for (const v of editVariants(term)) out.add(v);
  }

  return [...out].join(" ");
};

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Mongo filter for names containing every query term at a word start (the last as
// a prefix). Catches what $text misses: stopword-only queries ("The Who"), partial
// last words, and non-stemmed forms.
export const nameWordsFilter = (query: string) => {
  const terms = tokenize(query);
  if (!terms.length) return null;

  return {
    $and: terms.map((t, i) => ({
      name: {
        $regex: `(^|[^a-z0-9])${escapeRegex(t)}${i === terms.length - 1 ? "" : "($|[^a-z0-9])"}`,
        $options: "i"
      }
    }))
  };
};
