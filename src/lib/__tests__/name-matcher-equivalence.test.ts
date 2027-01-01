/**
 * The matcher skips pairs that cannot win and remembers normalized names. Both
 * are speed only: every score, tie and alternative must equal the plain version
 * frozen below (master as of 2027-01). Change that copy only on a deliberate
 * change to the scoring itself.
 */
import { describe, expect, it, vi } from "vitest";
import type { Franchisee, Supplier } from "@/db/schema";
import {
  calculateSimilarity,
  combinedSimilarity,
  createNameMemo,
  generateNameVariants,
  jaroWinklerSimilarity,
  levenshteinDistance,
  matchFranchiseeName,
  matchFranchiseeNames,
  normalizeName,
  similarityAtLeast,
  type MatchType,
} from "../franchisee-matcher";
import {
  matchSupplierName,
  matchSupplierNames,
  type SupplierMatchType,
} from "../supplier-matcher";

const db = vi.hoisted(() => ({ franchisees: [] as unknown[] }));
vi.mock("@/db", () => ({
  database: {
    select: () => ({ from: () => ({ orderBy: async () => db.franchisees }) }),
  },
}));

// ---------------------------------------------------------------------------
// Frozen copy of the plain scorer
// ---------------------------------------------------------------------------

function oldLevenshteinDistance(str1: string, str2: string): number {
  const m = str1.length;
  const n = str2.length;

  // Create distance matrix
  const dp: number[][] = Array(m + 1)
    .fill(null)
    .map(() => Array(n + 1).fill(0));

  // Initialize base cases
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  // Fill in the rest of the matrix
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (str1[i - 1] === str2[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1];
      } else {
        dp[i][j] = Math.min(
          dp[i - 1][j] + 1,     // deletion
          dp[i][j - 1] + 1,     // insertion
          dp[i - 1][j - 1] + 1  // substitution
        );
      }
    }
  }

  return dp[m][n];
}

function oldCalculateSimilarity(str1: string, str2: string): number {
  if (str1 === str2) return 1;
  if (str1.length === 0 || str2.length === 0) return 0;

  const distance = oldLevenshteinDistance(str1, str2);
  const maxLength = Math.max(str1.length, str2.length);

  return 1 - distance / maxLength;
}

function oldJaroWinklerSimilarity(str1: string, str2: string): number {
  if (str1 === str2) return 1;
  if (str1.length === 0 || str2.length === 0) return 0;

  const matchWindow = Math.floor(Math.max(str1.length, str2.length) / 2) - 1;

  const str1Matches: boolean[] = Array(str1.length).fill(false);
  const str2Matches: boolean[] = Array(str2.length).fill(false);

  let matches = 0;
  let transpositions = 0;

  // Find matching characters
  for (let i = 0; i < str1.length; i++) {
    const start = Math.max(0, i - matchWindow);
    const end = Math.min(i + matchWindow + 1, str2.length);

    for (let j = start; j < end; j++) {
      if (str2Matches[j] || str1[i] !== str2[j]) continue;
      str1Matches[i] = true;
      str2Matches[j] = true;
      matches++;
      break;
    }
  }

  if (matches === 0) return 0;

  // Count transpositions
  let k = 0;
  for (let i = 0; i < str1.length; i++) {
    if (!str1Matches[i]) continue;
    while (!str2Matches[k]) k++;
    if (str1[i] !== str2[k]) transpositions++;
    k++;
  }

  // Jaro similarity
  const jaro = (
    matches / str1.length +
    matches / str2.length +
    (matches - transpositions / 2) / matches
  ) / 3;

  // Common prefix (up to 4 chars)
  let prefix = 0;
  for (let i = 0; i < Math.min(4, str1.length, str2.length); i++) {
    if (str1[i] === str2[i]) prefix++;
    else break;
  }

  // Jaro-Winkler (boost for common prefix)
  return jaro + prefix * 0.1 * (1 - jaro);
}

function oldCombinedSimilarity(str1: string, str2: string): number {
  const levSim = oldCalculateSimilarity(str1, str2);
  const jwSim = oldJaroWinklerSimilarity(str1, str2);

  // Weight Jaro-Winkler higher for name matching (better with transpositions)
  return levSim * 0.4 + jwSim * 0.6;
}

function oldGenerateNameVariants(name: string): string[] {
  const normalized = normalizeName(name);
  const variants = new Set<string>([normalized]);

  // Add version without common suffixes
  const suffixesToRemove = [
    "ltd", "inc", "corp", "בעמ", "בע\"מ", "llc", "limited",
    "branch", "סניף", "store", "חנות", "outlet"
  ];

  let withoutSuffix = normalized;
  for (const suffix of suffixesToRemove) {
    withoutSuffix = withoutSuffix.replace(new RegExp(`\\s*${suffix}\\s*$`, "i"), "").trim();
  }
  if (withoutSuffix !== normalized) {
    variants.add(withoutSuffix);
  }

  // Add version with numbers extracted (e.g., "Store 5" -> "store5", "store 5")
  const withoutSpaceBeforeNumbers = normalized.replace(/\s+(\d+)/g, "$1");
  if (withoutSpaceBeforeNumbers !== normalized) {
    variants.add(withoutSpaceBeforeNumbers);
  }

  // Add version with numbers as words (only for small numbers)
  const numberWords: Record<string, string> = {
    "1": "one", "2": "two", "3": "three", "4": "four", "5": "five",
    "6": "six", "7": "seven", "8": "eight", "9": "nine", "10": "ten"
  };

  // Add version without numbers
  const withoutNumbers = normalized.replace(/\d+/g, "").replace(/\s+/g, " ").trim();
  if (withoutNumbers !== normalized && withoutNumbers.length > 2) {
    variants.add(withoutNumbers);
  }

  return Array.from(variants);
}

function oldFranchiseeScore(
  searchName: string,
  franchisee: Franchisee
): { score: number; matchedOn: string; matchType: MatchType } {
  const searchVariants = oldGenerateNameVariants(searchName);

  let bestScore = 0;
  let bestMatchedOn = "";
  let bestMatchType: MatchType = "no_match";

  // Check primary name
  const primaryNameVariants = oldGenerateNameVariants(franchisee.name);

  for (const searchVariant of searchVariants) {
    for (const nameVariant of primaryNameVariants) {
      // Check exact match first
      if (searchVariant === nameVariant) {
        return { score: 1, matchedOn: "name", matchType: "exact_name" };
      }

      // Calculate fuzzy similarity
      const score = oldCombinedSimilarity(searchVariant, nameVariant);
      if (score > bestScore) {
        bestScore = score;
        bestMatchedOn = "name";
        bestMatchType = "fuzzy_name";
      }
    }
  }

  // Check code (exact match only)
  const normalizedSearch = normalizeName(searchName);
  const normalizedCode = normalizeName(franchisee.code);
  if (normalizedSearch === normalizedCode) {
    return { score: 1, matchedOn: "code", matchType: "exact_code" };
  }

  // Check aliases
  const aliases = franchisee.aliases || [];
  for (const alias of aliases) {
    const aliasVariants = oldGenerateNameVariants(alias);

    for (const searchVariant of searchVariants) {
      for (const aliasVariant of aliasVariants) {
        // Check exact alias match
        if (searchVariant === aliasVariant) {
          return { score: 1, matchedOn: `alias:${alias}`, matchType: "exact_alias" };
        }

        // Calculate fuzzy similarity
        const score = oldCombinedSimilarity(searchVariant, aliasVariant);
        if (score > bestScore) {
          bestScore = score;
          bestMatchedOn = `alias:${alias}`;
          bestMatchType = "fuzzy_alias";
        }
      }
    }
  }

  // Token-sequence alias match: for long multi-token search strings
  // (e.g. Wolt invoice extraction "<legal> <trade_en> <trade_he>"), an
  // alias may appear as a contiguous sub-sequence of tokens rather than
  // equal the whole search string. Whole-string fuzzy similarity gets
  // diluted by the extra tokens, so this pass catches the uniquely
  // distinctive "NATANZON" / "ויני רגבה" case where the matcher would
  // otherwise prefer a franchisee that shares the legal entity.
  const searchTokens = normalizedSearch.split(/\s+/).filter((t) => t.length > 0);
  const searchTokenSet = new Set(searchTokens);
  for (const alias of aliases) {
    const normalizedAlias = normalizeName(alias);
    if (normalizedAlias.length < 4) continue; // Too short to be distinctive
    const aliasTokens = normalizedAlias.split(/\s+/).filter((t) => t.length > 0);
    if (aliasTokens.length === 0) continue;

    for (let i = 0; i + aliasTokens.length <= searchTokens.length; i++) {
      let matched = true;
      for (let j = 0; j < aliasTokens.length; j++) {
        if (searchTokens[i + j] !== aliasTokens[j]) {
          matched = false;
          break;
        }
      }
      if (matched) {
        // Slightly below 1 so a true whole-string exact alias still wins,
        // but above typical fuzzy scores (0.7-0.9).
        const score = Math.min(0.99, 0.9 + aliasTokens.length * 0.02);
        if (score > bestScore) {
          bestScore = score;
          bestMatchedOn = `token-seq-alias:${alias}`;
          bestMatchType = "exact_alias";
        }
        break;
      }
    }
  }

  // Bag-of-tokens alias match: Wolt invoice extraction can produce the
  // alias tokens in NON-CONTIGUOUS order — e.g. "בע\"מ עזריאלי ויני פט
  // חיפה ויני" has "ויני" and "חיפה" separated by "פט", so the contiguous
  // token-seq check above misses the "ויני חיפה" alias. A permutation-
  // tolerant bag match is the disambiguator: if ALL of the alias's
  // distinctive tokens appear anywhere in the input, the alias fits even
  // if the token order is scrambled by RTL flipping / OCR artifacts.
  //
  // Requires aliasTokens.length >= 2 so a single common token (e.g.
  // "ויני" alone) can't claim a match — two tokens in the right set give
  // us the disambiguating signal (e.g. "ויני" + "חיפה" only matches the
  // Haifa branch, never Hadera/Regba/Karmiel).
  for (const alias of aliases) {
    const normalizedAlias = normalizeName(alias);
    if (normalizedAlias.length < 4) continue;
    const aliasTokens = normalizedAlias
      .split(/\s+/)
      .filter((t) => t.length >= 2);
    if (aliasTokens.length < 2) continue;

    const allTokensFound = aliasTokens.every((t) => searchTokenSet.has(t));
    if (allTokensFound) {
      // Capped below the contiguous token-seq score so a true sub-sequence
      // match still wins; above fuzzy-similarity scores (typically 0.6-0.8).
      const score = Math.min(0.95, 0.85 + aliasTokens.length * 0.02);
      if (score > bestScore) {
        bestScore = score;
        bestMatchedOn = `bag-alias:${alias}`;
        bestMatchType = "exact_alias";
      }
    }
  }

  return { score: bestScore, matchedOn: bestMatchedOn, matchType: bestMatchType };
}

function oldSupplierScore(
  searchName: string,
  supplier: Supplier
): { score: number; matchedOn: string; matchType: SupplierMatchType } {
  const searchVariants = oldGenerateNameVariants(searchName);

  let bestScore = 0;
  let bestMatchedOn = "";
  let bestMatchType: SupplierMatchType = "no_match";

  // Check primary name
  const primaryNameVariants = oldGenerateNameVariants(supplier.name);

  for (const searchVariant of searchVariants) {
    for (const nameVariant of primaryNameVariants) {
      // Check exact match first
      if (searchVariant === nameVariant) {
        return { score: 1, matchedOn: "name", matchType: "exact_name" };
      }

      // Calculate fuzzy similarity
      const score = oldCombinedSimilarity(searchVariant, nameVariant);
      if (score > bestScore) {
        bestScore = score;
        bestMatchedOn = "name";
        bestMatchType = "fuzzy_name";
      }
    }
  }

  // Check code (exact match only)
  const normalizedSearch = normalizeName(searchName);
  const normalizedCode = normalizeName(supplier.code);
  if (normalizedSearch === normalizedCode) {
    return { score: 1, matchedOn: "code", matchType: "exact_code" };
  }

  // Check BKMV aliases
  const bkmvAliases = supplier.bkmvAliases || [];
  for (const alias of bkmvAliases) {
    const aliasVariants = oldGenerateNameVariants(alias);

    for (const searchVariant of searchVariants) {
      for (const aliasVariant of aliasVariants) {
        // Check exact alias match
        if (searchVariant === aliasVariant) {
          return { score: 1, matchedOn: `bkmvAlias:${alias}`, matchType: "exact_alias" };
        }

        // Calculate fuzzy similarity
        const score = oldCombinedSimilarity(searchVariant, aliasVariant);
        if (score > bestScore) {
          bestScore = score;
          bestMatchedOn = `bkmvAlias:${alias}`;
          bestMatchType = "fuzzy_alias";
        }
      }
    }
  }

  return { score: bestScore, matchedOn: bestMatchedOn, matchType: bestMatchType };
}

/** Filter, score, stable sort, best + alternatives — as both matchers do. */
function oldRank<E, T>(
  entities: E[],
  score: (entity: E) => { score: number; matchedOn: string; matchType: T },
  minConfidence: number,
  maxAlternatives: number
) {
  const ranked = entities
    .map((entity) => ({ entity, ...score(entity) }))
    .filter((candidate) => candidate.score >= minConfidence)
    .sort((a, b) => b.score - a.score);
  return {
    best: ranked[0]
      ? [ranked[0].entity, ranked[0].score, ranked[0].matchType, ranked[0].matchedOn]
      : [null, 0, "no_match", null],
    alternatives: ranked
      .slice(1, maxAlternatives + 1)
      .map((candidate) => [candidate.entity, candidate.score, candidate.matchedOn]),
  };
}

// ---------------------------------------------------------------------------
// Seeded name generator
// ---------------------------------------------------------------------------

let seed = 20270101;
function random(): number {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const int = (max: number) => Math.floor(random() * max);
const pick = <T,>(items: readonly T[]): T => items[int(items.length)];

const HEBREW = "אבגדהוזחטיכלמנסעפצקרשתםןץףך";
const WORDS = Array.from({ length: 60 }, () =>
  Array.from({ length: 2 + int(6) }, () => pick([...HEBREW])).join("")
);
const DECORATIONS = [
  ' בע"מ', " בע״מ", " בעמ", " ltd", " LTD.", " סניף", "- סניף 3", " 12", " 7 ",
  " (חיפה)", "!!", "  ", "_", " vinni", " KINGKONG", " 😀", "é", "\t", " store",
];
const ODD_NAMES = [
  "", " ", "-", '"', "א", "אב", "1", "12", "בע\"מ", "a", "😀", "ltd", "...", "ויני ויני ויני",
  "א".repeat(40), "אב ".repeat(190), "קינג קונג ".repeat(54) + "בע\"מ",
];

function randomName(): string {
  if (random() < 0.05) return pick(ODD_NAMES);
  let name = Array.from({ length: 1 + int(4) }, () => pick(WORDS)).join(pick([" ", " ", "-", "  "]));
  while (random() < 0.4) name += pick(DECORATIONS);
  return name;
}
function typo(name: string): string {
  const at = int(name.length + 1);
  return name.slice(0, at) + pick(["", "א", "ר", " ", "-", "5"]) + name.slice(at + int(2));
}
/** A short, often repeated pool: exact hits, near misses and ties all happen. */
function nameLike(pool: string[]): string {
  const roll = random();
  if (roll < 0.25) return pick(pool);
  if (roll < 0.6) return typo(pick(pool));
  if (roll < 0.75) return `${pick(pool)} ${pick(pool)}`;
  return randomName();
}

const pool = Array.from({ length: 50 }, randomName);
const franchisees = Array.from({ length: 24 }, (_, i) => ({
  id: `f${i}`,
  name: nameLike(pool),
  code: i % 5 ? `FR${i}` : pick(pool),
  brandId: i % 2 ? "b1" : "b2",
  isActive: i % 7 !== 0,
  companyId: i === 3 ? "510000003" : null,
  aliases: i % 6 ? Array.from({ length: int(7) }, () => nameLike(pool)) : null,
})) as unknown as Franchisee[];
const suppliers = Array.from({ length: 24 }, (_, i) => ({
  id: `s${i}`,
  name: nameLike(pool),
  code: i % 5 ? `SU${i}` : pick(pool),
  isActive: i % 7 !== 0,
  isHidden: i % 9 === 0,
  bkmvAliases: i % 6 ? Array.from({ length: int(7) }, () => nameLike(pool)) : null,
})) as unknown as Supplier[];
const names = Array.from({ length: 250 }, () => nameLike(pool)).concat(ODD_NAMES);

// ---------------------------------------------------------------------------

describe("string similarity", () => {
  const pairs = Array.from({ length: 4000 }, (): [string, string] => {
    const a = random() < 0.5 ? normalizeName(randomName()) : randomName();
    return [a, random() < 0.5 ? typo(typo(a)) : randomName()];
  });

  it("gives the same numbers as the plain algorithms", () => {
    for (const [a, b] of pairs) {
      expect(levenshteinDistance(a, b)).toBe(oldLevenshteinDistance(a, b));
      expect(calculateSimilarity(a, b)).toBe(oldCalculateSimilarity(a, b));
      expect(jaroWinklerSimilarity(a, b)).toBe(oldJaroWinklerSimilarity(a, b));
      expect(combinedSimilarity(a, b)).toBe(oldCombinedSimilarity(a, b));
      expect(generateNameVariants(a)).toEqual(oldGenerateNameVariants(a));
    }
  });

  it("only skips a pair whose real score is below the floor", () => {
    const memo = createNameMemo();
    let skipped = 0;
    for (const [a, b] of pairs) {
      const exact = oldCombinedSimilarity(a, b);
      // The pair's own score is the tightest floor it must still survive
      for (const floor of [0, 0.6, 0.7, exact, random()]) {
        const score = similarityAtLeast(a, b, floor, memo);
        if (score === exact) continue;
        skipped++;
        expect(score).toBe(0);
        expect(exact).toBeLessThan(floor);
      }
    }
    expect(skipped).toBeGreaterThan(1000);
  });
});

describe("matchers", () => {
  it.each([
    [0.7, 3],
    [0.6, 3],
    [0.95, 24],
    [0, 24],
    [1, 3],
  ])("rank franchisees as before (min %s, %s alternatives)", (minConfidence, maxAlternatives) => {
    const batch = matchFranchiseeNames(names, franchisees, { minConfidence, maxAlternatives });
    names.forEach((name, i) => {
      const expected = oldRank<Franchisee, MatchType>(
        franchisees.filter((f) => f.isActive),
        (f) => oldFranchiseeScore(name, f),
        minConfidence,
        maxAlternatives
      );
      for (const result of [
        batch.results[i],
        matchFranchiseeName(name, franchisees, { minConfidence, maxAlternatives }),
      ]) {
        expect({
          best: [result.matchedFranchisee, result.confidence, result.matchType, result.matchedOn],
          alternatives: result.alternatives.map((a) => [a.franchisee, a.confidence, a.matchedOn]),
        }).toEqual(expected);
      }
    });
  });

  it.each([
    [0.7, 3],
    [0.6, 3],
    [0, 24],
  ])("rank suppliers as before (min %s, %s alternatives)", (minConfidence, maxAlternatives) => {
    const batch = matchSupplierNames(names, suppliers, { minConfidence, maxAlternatives });
    names.forEach((name, i) => {
      const expected = oldRank<Supplier, SupplierMatchType>(
        suppliers.filter((s) => s.isActive && !s.isHidden),
        (s) => oldSupplierScore(name, s),
        minConfidence,
        maxAlternatives
      );
      for (const result of [
        batch.results[i],
        matchSupplierName(name, suppliers, { minConfidence, maxAlternatives }),
      ]) {
        expect({
          best: [result.matchedSupplier, result.confidence, result.matchType, result.matchedOn],
          alternatives: result.alternatives.map((a) => [a.supplier, a.confidence, a.matchedOn]),
        }).toEqual(expected);
      }
    });
  });
});

describe("matchFranchiseeNamesFromFile", () => {
  it("matches repeated names once without the rows sharing a result", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    db.franchisees = franchisees;
    const { matchFranchiseeNamesFromFile } = await import("@/data-access/franchisees");
    const rows = Array.from({ length: 400 }, (_, i) => ({
      franchisee: names[i % 40],
      // Same name, but this row is settled by its business ID
      franchiseeId: i === 41 ? "510000003" : undefined,
      rowNumber: i + 2,
      netAmount: i * 1.5,
    }));

    const matched = await matchFranchiseeNamesFromFile(rows);

    expect(matched).toEqual(
      rows.map((row) => ({
        ...row,
        matchResult: row.franchiseeId
          ? expect.objectContaining({ matchType: "exact_code", confidence: 1 })
          : matchFranchiseeName(row.franchisee, franchisees),
      }))
    );

    const i = matched.findIndex((row) => row.matchResult.alternatives.length > 0);
    const [first, repeat] = [matched[i].matchResult, matched[i + 80].matchResult];
    expect(repeat).toEqual(first);
    const untouched = structuredClone(repeat);
    first.confidence = -1;
    first.matchedFranchisee = null;
    first.alternatives[0].confidence = -1;
    first.alternatives.pop();
    expect(repeat).toEqual(untouched);
  });
});
