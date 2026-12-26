// Pure, zero-dependency search, CSV parsing, formatting, and URL-state module.
// Runs identically in Vite browser bundles and Node's built-in test runner (`node --test`).

export type CompanyState =
  | 'Delhi'
  | 'Gujarat'
  | 'Karnataka'
  | 'Kerala'
  | 'Maharashtra'
  | 'Rajasthan'
  | 'Tamil Nadu'
  | 'Telangana'
  | 'Uttar Pradesh'
  | 'West Bengal';

export type CompanyStatus =
  | 'Active'
  | 'Amalgamated'
  | 'Strike Off'
  | 'Under Liquidation';

export type SortOption =
  | 'best'
  | 'name-asc'
  | 'inc-desc'
  | 'inc-asc'
  | 'cap-desc'
  | 'cap-asc';

export type SearchMode =
  | 'empty'
  | 'browse'
  | 'results'
  | 'fallback'
  | 'too-broad'
  | 'hidden-by-filters'
  | 'no-results';

export type MatchTier =
  | 'cin-exact'
  | 'name-exact'
  | 'name-strong'
  | 'name-fuzzy'
  | 'cin-prefix'
  | 'cin-partial'
  | 'old-exact'
  | 'old-fuzzy'
  | 'partial-fallback'
  | 'browse';

export interface Company {
  company_number: string;
  name: string;
  old_name: string;
  state: CompanyState;
  incorporated: string;
  status: CompanyStatus;
  paid_up_capital_inr: number;
}

export interface IndexedCompany {
  company: Company;
  cinUpper: string;
  fullNormName: string;
  coreName: string;
  nameTokens: string[];
  nameHasIndia: boolean;
  fullNormOldName: string;
  coreOldName: string;
  oldNameTokens: string[];
}

export interface SearchQueryInput {
  rawQuery: string;
  selectedStates: readonly string[];
  selectedStatuses: readonly string[];
  sort: SortOption;
  browseAll?: boolean;
}

export interface WordCorrection {
  typed: string;
  matched: string;
}

export interface TextSpan {
  start: number;
  end: number;
}

export interface SearchResult {
  company: Company;
  score: number;
  tier: MatchTier;
  label: string;
  corrections: WordCorrection[];
  matchedWords: string[];
  unmatchedWords: string[];
  currentNameMatched: boolean;
  oldNameMatched: boolean;
  nameHighlightTerms: string[];
  oldNameHighlightTerms: string[];
  cinHighlight: TextSpan | null;
}

export interface SearchResponse {
  mode: SearchMode;
  results: SearchResult[];
  totalUnfiltered: number;
  didYouMean: string | null;
  fallbackSummary: { matched: string[]; unmatched: string[] } | null;
  stateCounts: Record<string, number>;
  statusCounts: Record<string, number>;
  truncated: boolean;
  query: string;
}

export interface UrlSearchState {
  q: string;
  states: string[];
  statuses: string[];
  sort: SortOption;
  browse: boolean;
}

export const MAX_QUERY_LENGTH = 100;
export const PAGE_BATCH_SIZE = 30;
export const DEBOUNCE_MS = 140;

export const GENERIC_WORDS = new Set([
  'private',
  'limited',
  'pvt',
  'ltd',
  'india',
]);

// High-frequency industry words in companies.csv (37-65 rows each; every brand word is <= 31).
// Used solely to block noisy fallback partial matches like "Zxyqwerty Chemicals".
export const SECTOR_WORDS = new Set([
  'agro',
  'chemicals',
  'electricals',
  'foods',
  'healthcare',
  'infra',
  'logistics',
  'packaging',
  'software',
  'steels',
  'textiles',
  'trading',
]);

const VALID_SORTS: readonly SortOption[] = [
  'best',
  'name-asc',
  'inc-desc',
  'inc-asc',
  'cap-desc',
  'cap-asc',
];

const REQUIRED_COLUMNS = [
  'company_number',
  'name',
  'old_name',
  'state',
  'incorporated',
  'status',
  'paid_up_capital_inr',
] as const;

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

const LEGAL_SUFFIX_PATTERNS = [
  /\bprivate limited$/,
  /\bpvt limited$/,
  /\bprivate ltd$/,
  /\bpvt ltd$/,
  /\blimited$/,
  /\bltd$/,
];

// ---------------------------------------------------------------------------
// 1. CSV parsing
// ---------------------------------------------------------------------------

function splitCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      fields.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

export function parseCompaniesCsv(csvText: string): Company[] {
  const lines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0);

  if (lines.length === 0) {
    throw new Error('companies.csv is empty.');
  }

  const headers = splitCsvLine(lines[0]);
  const colIndex = new Map<string, number>();
  headers.forEach((h, i) => colIndex.set(h, i));

  for (const col of REQUIRED_COLUMNS) {
    if (!colIndex.has(col)) {
      throw new Error(`companies.csv is missing required column "${col}".`);
    }
  }

  const get = (row: string[], col: string) => row[colIndex.get(col)!] ?? '';

  return lines.slice(1).map((line, idx) => {
    const row = splitCsvLine(line);
    const capitalRaw = get(row, 'paid_up_capital_inr');
    const capital = Number(capitalRaw);
    if (!Number.isFinite(capital) || capital < 0) {
      throw new Error(
        `Invalid paid_up_capital_inr "${capitalRaw}" at row ${idx + 2}.`,
      );
    }

    return {
      company_number: get(row, 'company_number'),
      name: get(row, 'name'),
      old_name: get(row, 'old_name'),
      state: get(row, 'state') as CompanyState,
      incorporated: get(row, 'incorporated'),
      status: get(row, 'status') as CompanyStatus,
      paid_up_capital_inr: capital,
    };
  });
}

// ---------------------------------------------------------------------------
// 2. Formatting helpers
// ---------------------------------------------------------------------------

/** Formats ISO YYYY-MM-DD as "23 Oct 1997" without timezone drift. */
export function formatDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const year = Number(parts[0]);
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(day) ||
    monthIdx < 0 ||
    monthIdx > 11
  ) {
    return isoDate;
  }
  return `${day} ${MONTHS[monthIdx]} ${year}`;
}

function formatCompactNumber(value: number): string {
  return value.toFixed(2).replace(/\.?0+$/, '');
}

/** Compact Indian lakh/crore notation for result cards (e.g., "₹4.29 Cr", "₹85 L"). */
export function formatCapitalCompact(inr: number): string {
  if (inr >= 10_000_000) {
    return `₹${formatCompactNumber(inr / 10_000_000)} Cr`;
  }
  return `₹${formatCompactNumber(inr / 100_000)} L`;
}

const EXACT_INR_FORMATTER = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

/** Exact Indian-grouped rupee amount for the detail drawer (e.g., "₹4,29,00,000"). */
export function formatCapitalExact(inr: number): string {
  return EXACT_INR_FORMATTER.format(inr);
}

// ---------------------------------------------------------------------------
// 3. URL state helpers (subpath-safe query params)
// ---------------------------------------------------------------------------

export function parseUrlState(
  search: string,
  validStates: readonly string[],
  validStatuses: readonly string[],
): UrlSearchState {
  const params = new URLSearchParams(search);
  const stateSet = new Set(validStates);
  const statusSet = new Set(validStatuses);

  const rawQ = params.get('q') ?? '';
  const q = rawQ.slice(0, MAX_QUERY_LENGTH);

  const states = (params.get('state') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s, i, arr) => stateSet.has(s) && arr.indexOf(s) === i);

  const statuses = (params.get('status') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s, i, arr) => statusSet.has(s) && arr.indexOf(s) === i);

  const sortParam = params.get('sort') ?? 'best';
  const sort: SortOption = VALID_SORTS.includes(sortParam as SortOption)
    ? (sortParam as SortOption)
    : 'best';

  const browse = params.get('browse') === '1';

  return { q, states, statuses, sort, browse };
}

export function serializeUrlState(state: UrlSearchState): string {
  const params = new URLSearchParams();
  const cappedQ = state.q.slice(0, MAX_QUERY_LENGTH);
  if (cappedQ.trim().length > 0) params.set('q', cappedQ);
  if (state.states.length > 0) params.set('state', state.states.join(','));
  if (state.statuses.length > 0) params.set('status', state.statuses.join(','));
  if (state.sort !== 'best') params.set('sort', state.sort);
  if (state.browse && cappedQ.trim().length === 0) params.set('browse', '1');
  const encoded = params.toString();
  return encoded ? `?${encoded}` : '';
}

// ---------------------------------------------------------------------------
// 4. Normalization, indexing, and token scoring
// ---------------------------------------------------------------------------

/** Lowercase, remove punctuation (including parentheses around "(India)"), collapse spaces. */
export function normalizeText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function stripLegalSuffix(norm: string): string {
  let result = norm;
  for (const pattern of LEGAL_SUFFIX_PATTERNS) {
    if (pattern.test(result)) {
      result = result.replace(pattern, '').trim();
      break;
    }
  }
  return result;
}

function toCoreName(norm: string): string {
  return stripLegalSuffix(norm)
    .split(' ')
    .filter((tok) => tok.length > 0 && tok !== 'india')
    .join(' ');
}

function extractMeaningfulTokens(norm: string): string[] {
  if (!norm) return [];
  return norm
    .split(' ')
    .filter((tok) => tok.length > 0 && !GENERIC_WORDS.has(tok));
}

export function buildSearchIndex(companies: readonly Company[]): IndexedCompany[] {
  return companies.map((company) => {
    const fullNormName = normalizeText(company.name);
    const fullNormOldName = normalizeText(company.old_name);
    return {
      company,
      cinUpper: company.company_number.toUpperCase(),
      fullNormName,
      coreName: toCoreName(fullNormName),
      nameTokens: extractMeaningfulTokens(fullNormName),
      nameHasIndia: fullNormName.split(' ').includes('india'),
      fullNormOldName,
      coreOldName: fullNormOldName ? toCoreName(fullNormOldName) : '',
      oldNameTokens: extractMeaningfulTokens(fullNormOldName),
    };
  });
}

/**
 * Optimal String Alignment (Damerau-Levenshtein) distance:
 * counts insertions, deletions, substitutions, and adjacent letter swaps as 1 edit.
 */
export function damerauLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0),
  );

  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(
        dp[i - 1][j] + 1, // deletion
        dp[i][j - 1] + 1, // insertion
        dp[i - 1][j - 1] + cost, // substitution
      );
      if (
        i > 1 &&
        j > 1 &&
        a[i - 1] === b[j - 2] &&
        a[i - 2] === b[j - 1]
      ) {
        best = Math.min(best, dp[i - 2][j - 2] + 1); // adjacent transposition
      }
      dp[i][j] = best;
    }
  }
  return dp[m][n];
}

type TokenMatchKind = 'exact' | 'prefix' | 'typo' | 'substring';

interface TokenScore {
  score: number;
  kind: TokenMatchKind;
}

function scoreTokenAgainstWord(queryToken: string, targetWord: string): TokenScore | null {
  if (queryToken === targetWord) {
    return { score: 100, kind: 'exact' };
  }
  if (queryToken.length >= 3 && targetWord.startsWith(queryToken)) {
    return { score: 85, kind: 'prefix' };
  }

  // Primary typo check: Damerau-Levenshtein scaled to word length.
  // Phonetic skeleton was tested and dropped because it produced false positives
  // ("corner", "turner", "burner" -> "Girnar"); edit distance alone handles
  // missing, extra, substituted, and transposed letters (including "Zefyrus" -> "Zephyrus").
  if (queryToken.length >= 4 && Math.abs(queryToken.length - targetWord.length) <= 2) {
    const maxDist = queryToken.length <= 5 ? 1 : 2;
    const dist = damerauLevenshtein(queryToken, targetWord);
    if (dist <= maxDist) {
      return { score: dist === 1 ? 75 : 62, kind: 'typo' };
    }
  }

  if (queryToken.length >= 4 && targetWord.includes(queryToken)) {
    return { score: 55, kind: 'substring' };
  }

  return null;
}

interface PairedToken {
  queryIdx: number;
  targetIdx: number;
  typed: string;
  matched: string;
  score: number;
  kind: TokenMatchKind;
}

interface FieldMatch {
  pairs: PairedToken[];
  allMatched: boolean;
  hasFuzzy: boolean;
  avgScore: number;
  corrections: WordCorrection[];
  matchedWords: string[];
  unmatchedWords: string[];
}

function matchTokensToField(
  queryTokens: string[],
  targetTokens: string[],
): FieldMatch {
  const candidates: PairedToken[] = [];
  for (let qi = 0; qi < queryTokens.length; qi++) {
    for (let ti = 0; ti < targetTokens.length; ti++) {
      const hit = scoreTokenAgainstWord(queryTokens[qi], targetTokens[ti]);
      if (hit) {
        candidates.push({
          queryIdx: qi,
          targetIdx: ti,
          typed: queryTokens[qi],
          matched: targetTokens[ti],
          score: hit.score,
          kind: hit.kind,
        });
      }
    }
  }

  // Greedy highest-score disjoint assignment (one target word satisfies at most one query word).
  candidates.sort((a, b) => b.score - a.score || a.queryIdx - b.queryIdx);
  const usedQ = new Set<number>();
  const usedT = new Set<number>();
  const pairs: PairedToken[] = [];

  for (const c of candidates) {
    if (usedQ.has(c.queryIdx) || usedT.has(c.targetIdx)) continue;
    usedQ.add(c.queryIdx);
    usedT.add(c.targetIdx);
    pairs.push(c);
  }

  pairs.sort((a, b) => a.queryIdx - b.queryIdx);

  const corrections: WordCorrection[] = pairs
    .filter((p) => p.kind === 'typo')
    .map((p) => ({ typed: p.typed, matched: p.matched }));

  const matchedWords = pairs.map((p) => p.matched);
  const unmatchedWords = queryTokens.filter((_, qi) => !usedQ.has(qi));
  const avgScore =
    pairs.length > 0
      ? pairs.reduce((sum, p) => sum + p.score, 0) / pairs.length
      : 0;
  const hasFuzzy = pairs.some(
    (p) => p.kind === 'typo' || p.kind === 'substring',
  );

  return {
    pairs,
    allMatched: pairs.length === queryTokens.length && queryTokens.length > 0,
    hasFuzzy,
    avgScore,
    corrections,
    matchedWords,
    unmatchedWords,
  };
}

function titleCaseWord(word: string): string {
  return word ? word[0].toUpperCase() + word.slice(1) : word;
}

function formatCorrectionText(corrections: WordCorrection[]): string {
  return corrections
    .map((c) => `"${c.typed}" as "${titleCaseWord(c.matched)}"`)
    .join(', ');
}

function buildNameHighlights(
  matchedWords: string[],
  typedIndia: boolean,
  nameHasIndia: boolean,
): string[] {
  const unique = new Set(matchedWords);
  if (typedIndia && nameHasIndia) unique.add('india');
  return [...unique];
}

// ---------------------------------------------------------------------------
// 5. Ranking, tie-break, sorting, facets, and Did You Mean
// ---------------------------------------------------------------------------

function compareBestMatch(a: SearchResult, b: SearchResult): number {
  if (b.score !== a.score) return b.score - a.score;
  const aActive = a.company.status === 'Active' ? 0 : 1;
  const bActive = b.company.status === 'Active' ? 0 : 1;
  if (aActive !== bActive) return aActive - bActive;
  const nameCmp = a.company.name.localeCompare(b.company.name);
  if (nameCmp !== 0) return nameCmp;
  const dateCmp = a.company.incorporated.localeCompare(b.company.incorporated);
  if (dateCmp !== 0) return dateCmp;
  return a.company.company_number.localeCompare(b.company.company_number);
}

function sortResults(results: SearchResult[], sort: SortOption, isBrowse: boolean): SearchResult[] {
  const copy = [...results];
  const effectiveSort: SortOption = sort === 'best' && isBrowse ? 'name-asc' : sort;

  copy.sort((a, b) => {
    switch (effectiveSort) {
      case 'best':
        return compareBestMatch(a, b);
      case 'name-asc':
        return (
          a.company.name.localeCompare(b.company.name) ||
          a.company.incorporated.localeCompare(b.company.incorporated) ||
          a.company.company_number.localeCompare(b.company.company_number)
        );
      case 'inc-desc':
        return (
          b.company.incorporated.localeCompare(a.company.incorporated) ||
          a.company.name.localeCompare(b.company.name) ||
          a.company.company_number.localeCompare(b.company.company_number)
        );
      case 'inc-asc':
        return (
          a.company.incorporated.localeCompare(b.company.incorporated) ||
          a.company.name.localeCompare(b.company.name) ||
          a.company.company_number.localeCompare(b.company.company_number)
        );
      case 'cap-desc':
        return (
          b.company.paid_up_capital_inr - a.company.paid_up_capital_inr ||
          a.company.name.localeCompare(b.company.name) ||
          a.company.company_number.localeCompare(b.company.company_number)
        );
      case 'cap-asc':
        return (
          a.company.paid_up_capital_inr - b.company.paid_up_capital_inr ||
          a.company.name.localeCompare(b.company.name) ||
          a.company.company_number.localeCompare(b.company.company_number)
        );
    }
  });

  return copy;
}

function computeFacetCounts(
  baseResults: readonly SearchResult[],
  allStates: readonly string[],
  allStatuses: readonly string[],
  selectedStates: ReadonlySet<string>,
  selectedStatuses: ReadonlySet<string>,
): { stateCounts: Record<string, number>; statusCounts: Record<string, number> } {
  const stateCounts: Record<string, number> = {};
  const statusCounts: Record<string, number> = {};
  for (const s of allStates) stateCounts[s] = 0;
  for (const st of allStatuses) statusCounts[st] = 0;

  // Disjunctive counts: each facet reflects query + the OTHER facet, never itself.
  for (const item of baseResults) {
    const matchesStatus =
      selectedStatuses.size === 0 || selectedStatuses.has(item.company.status);
    const matchesState =
      selectedStates.size === 0 || selectedStates.has(item.company.state);

    if (matchesStatus) {
      stateCounts[item.company.state] = (stateCounts[item.company.state] ?? 0) + 1;
    }
    if (matchesState) {
      statusCounts[item.company.status] = (statusCounts[item.company.status] ?? 0) + 1;
    }
  }

  return { stateCounts, statusCounts };
}

function toDisplayCore(name: string): string {
  return name
    .replace(/\s*\(india\)\s*/gi, ' ')
    .replace(/\s+india\s+/gi, ' ')
    .replace(/\s+(private limited|pvt\.?\s*ltd\.?|private ltd\.?|limited|ltd\.?)$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Picks at most ONE best suggestion for non-numeric zero-result queries. */
function findBestSuggestion(
  index: readonly IndexedCompany[],
  queryCore: string,
  queryTokens: readonly string[],
): string | null {
  if (!queryCore || queryTokens.length === 0) return null;

  const seen = new Set<string>();
  let bestDisplay: string | null = null;
  let bestDistance = Infinity;
  let bestLengthDiff = Infinity;

  for (const entry of index) {
    const candidates = [
      { core: entry.coreName, display: toDisplayCore(entry.company.name) },
      ...(entry.coreOldName
        ? [{ core: entry.coreOldName, display: toDisplayCore(entry.company.old_name) }]
        : []),
    ];

    for (const c of candidates) {
      if (!c.core || seen.has(c.core)) continue;
      seen.add(c.core);

      const dist = damerauLevenshtein(queryCore, c.core);
      const maxAllowed = Math.max(2, Math.floor(Math.max(queryCore.length, c.core.length) * 0.35));
      if (dist > maxAllowed || dist === 0) continue;

      const lengthDiff = Math.abs(queryCore.length - c.core.length);
      if (
        dist < bestDistance ||
        (dist === bestDistance && lengthDiff < bestLengthDiff) ||
        (dist === bestDistance &&
          lengthDiff === bestLengthDiff &&
          bestDisplay !== null &&
          c.display.localeCompare(bestDisplay) < 0)
      ) {
        bestDistance = dist;
        bestLengthDiff = lengthDiff;
        bestDisplay = c.display;
      }
    }
  }

  return bestDisplay;
}

function collectFacetsUniverse(index: readonly IndexedCompany[]): {
  allStates: string[];
  allStatuses: string[];
} {
  const states = new Set<string>();
  const statuses = new Set<string>();
  for (const entry of index) {
    states.add(entry.company.state);
    statuses.add(entry.company.status);
  }
  return {
    allStates: [...states].sort((a, b) => a.localeCompare(b)),
    allStatuses: [...statuses].sort((a, b) => {
      if (a === 'Active') return -1;
      if (b === 'Active') return 1;
      return a.localeCompare(b);
    }),
  };
}

function toBrowseResult(company: Company): SearchResult {
  return {
    company,
    score: 0,
    tier: 'browse',
    label: '',
    corrections: [],
    matchedWords: [],
    unmatchedWords: [],
    currentNameMatched: false,
    oldNameMatched: false,
    nameHighlightTerms: [],
    oldNameHighlightTerms: [],
    cinHighlight: null,
  };
}

// ---------------------------------------------------------------------------
// 6. Main search entry point
// ---------------------------------------------------------------------------

export function searchCompanies(
  index: readonly IndexedCompany[],
  input: SearchQueryInput,
): SearchResponse {
  const truncated = input.rawQuery.length > MAX_QUERY_LENGTH;
  const query = input.rawQuery.slice(0, MAX_QUERY_LENGTH);
  const trimmed = query.trim();

  const selectedStates = new Set(input.selectedStates);
  const selectedStatuses = new Set(input.selectedStatuses);
  const { allStates, allStatuses } = collectFacetsUniverse(index);

  const filterRows = (rows: readonly SearchResult[]): SearchResult[] =>
    rows.filter((r) => {
      const stateOk =
        selectedStates.size === 0 || selectedStates.has(r.company.state);
      const statusOk =
        selectedStatuses.size === 0 || selectedStatuses.has(r.company.status);
      return stateOk && statusOk;
    });

  // Case 1: Empty query
  if (trimmed.length === 0) {
    const allBrowse = index.map((entry) => toBrowseResult(entry.company));
    const { stateCounts, statusCounts } = computeFacetCounts(
      allBrowse,
      allStates,
      allStatuses,
      selectedStates,
      selectedStatuses,
    );

    const hasFilters = selectedStates.size > 0 || selectedStatuses.size > 0;
    if (!input.browseAll && !hasFilters) {
      return {
        mode: 'empty',
        results: [],
        totalUnfiltered: 0,
        didYouMean: null,
        fallbackSummary: null,
        stateCounts,
        statusCounts,
        truncated,
        query,
      };
    }

    const filtered = filterRows(allBrowse);
    return {
      mode: 'browse',
      results: sortResults(filtered, input.sort, true),
      totalUnfiltered: allBrowse.length,
      didYouMean: null,
      fallbackSummary: null,
      stateCounts,
      statusCounts,
      truncated,
      query,
    };
  }

  // Case 2: Company number (CIN) mode when query contains any digit
  const compactCin = trimmed.replace(/\s+/g, '').toUpperCase();
  const hasDigits = /\d/.test(compactCin);

  if (hasDigits) {
    const cinMatches: SearchResult[] = [];
    for (const entry of index) {
      const pos = entry.cinUpper.indexOf(compactCin);
      if (pos === -1) continue;

      let score: number;
      let tier: MatchTier;
      let label: string;
      if (entry.cinUpper === compactCin) {
        score = 1000;
        tier = 'cin-exact';
        label = 'Exact company number match';
      } else if (pos === 0) {
        score = 650;
        tier = 'cin-prefix';
        label = `Company number starts with "${compactCin}"`;
      } else {
        score = 550;
        tier = 'cin-partial';
        label = `Company number contains "${compactCin}"`;
      }

      cinMatches.push({
        company: entry.company,
        score,
        tier,
        label,
        corrections: [],
        matchedWords: [compactCin],
        unmatchedWords: [],
        currentNameMatched: false,
        oldNameMatched: false,
        nameHighlightTerms: [],
        oldNameHighlightTerms: [],
        cinHighlight: { start: pos, end: pos + compactCin.length },
      });
    }

    const { stateCounts, statusCounts } = computeFacetCounts(
      cinMatches,
      allStates,
      allStatuses,
      selectedStates,
      selectedStatuses,
    );
    const filtered = filterRows(cinMatches);
    const mode: SearchMode =
      cinMatches.length === 0
        ? 'no-results'
        : filtered.length === 0
          ? 'hidden-by-filters'
          : 'results';

    return {
      mode,
      results: sortResults(filtered, input.sort, false),
      totalUnfiltered: cinMatches.length,
      // Locked rule: unmatched numeric/CIN queries NEVER get fuzzy name suggestions.
      didYouMean: null,
      fallbackSummary: null,
      stateCounts,
      statusCounts,
      truncated,
      query,
    };
  }

  // Case 3: Normalize text and gate generic-only queries
  const normQuery = normalizeText(trimmed);
  const coreQuery = toCoreName(normQuery);
  const typedIndia = normQuery.split(' ').includes('india');
  const meaningfulTokens = extractMeaningfulTokens(normQuery);

  if (meaningfulTokens.length === 0) {
    const emptyCounts = computeFacetCounts(
      [],
      allStates,
      allStatuses,
      selectedStates,
      selectedStatuses,
    );
    return {
      mode: 'too-broad',
      results: [],
      totalUnfiltered: 0,
      didYouMean: null,
      fallbackSummary: null,
      stateCounts: emptyCounts.stateCounts,
      statusCounts: emptyCounts.statusCounts,
      truncated,
      query,
    };
  }

  // Case 4: Strict all-words matching on current name and old name
  const strictMatches: SearchResult[] = [];

  for (const entry of index) {
    const nameMatch = matchTokensToField(meaningfulTokens, entry.nameTokens);
    const oldMatch =
      entry.oldNameTokens.length > 0
        ? matchTokensToField(meaningfulTokens, entry.oldNameTokens)
        : null;

    const currentStrict = nameMatch.allMatched;
    const oldStrict = oldMatch !== null && oldMatch.allMatched;
    if (!currentStrict && !oldStrict) continue;

    if (currentStrict) {
      let tier: MatchTier;
      let score: number;
      let label: string;

      if (coreQuery === entry.coreName) {
        tier = 'name-exact';
        score = 900;
        if (typedIndia === entry.nameHasIndia) score += 10;
        if (normQuery === entry.fullNormName) score += 5;
        label = 'Exact name match';
      } else if (!nameMatch.hasFuzzy) {
        tier = 'name-strong';
        score = 800 + nameMatch.avgScore * 0.2;
        label = 'Matched name';
      } else {
        tier = 'name-fuzzy';
        score = 700 + nameMatch.avgScore * 0.4;
        label =
          nameMatch.corrections.length > 0
            ? `Similar spelling — matched ${formatCorrectionText(nameMatch.corrections)}`
            : 'Matched name';
      }

      strictMatches.push({
        company: entry.company,
        score,
        tier,
        label,
        corrections: nameMatch.corrections,
        matchedWords: nameMatch.matchedWords,
        unmatchedWords: [],
        currentNameMatched: true,
        oldNameMatched: oldStrict,
        nameHighlightTerms: buildNameHighlights(
          nameMatch.matchedWords,
          typedIndia,
          entry.nameHasIndia,
        ),
        oldNameHighlightTerms:
          oldStrict && oldMatch ? [...new Set(oldMatch.matchedWords)] : [],
        cinHighlight: null,
      });
    } else if (oldStrict && oldMatch) {
      const isExactOld = coreQuery === entry.coreOldName;
      const tier: MatchTier = isExactOld ? 'old-exact' : 'old-fuzzy';
      const score = isExactOld ? 480 : 400 + oldMatch.avgScore * 0.4;
      const label =
        oldMatch.corrections.length > 0
          ? `Similar spelling in old name — matched ${formatCorrectionText(oldMatch.corrections)}`
          : `Matched old name (formerly ${entry.company.old_name})`;

      strictMatches.push({
        company: entry.company,
        score,
        tier,
        label,
        corrections: oldMatch.corrections,
        matchedWords: oldMatch.matchedWords,
        unmatchedWords: [],
        currentNameMatched: false,
        oldNameMatched: true,
        nameHighlightTerms: [],
        oldNameHighlightTerms: [...new Set(oldMatch.matchedWords)],
        cinHighlight: null,
      });
    }
  }

  // If strict matches exist BEFORE filters, NEVER trigger fallback partial matching.
  if (strictMatches.length > 0) {
    const { stateCounts, statusCounts } = computeFacetCounts(
      strictMatches,
      allStates,
      allStatuses,
      selectedStates,
      selectedStatuses,
    );
    const filtered = filterRows(strictMatches);
    return {
      mode: filtered.length === 0 ? 'hidden-by-filters' : 'results',
      results: sortResults(filtered, input.sort, false),
      totalUnfiltered: strictMatches.length,
      didYouMean: null,
      fallbackSummary: null,
      stateCounts,
      statusCounts,
      truncated,
      query,
    };
  }

  // Case 5: Distinctive-word fallback partial matching (strict === 0 BEFORE filters)
  // Requires >= 2 meaningful words AND at least 1 matched distinctive word
  // (neither generic nor a high-frequency sector word).
  if (meaningfulTokens.length >= 2) {
    const fallbackMatches: SearchResult[] = [];
    const summaryMatched = new Set<string>();
    const summaryUnmatched = new Set<string>();

    for (const entry of index) {
      const nameMatch = matchTokensToField(meaningfulTokens, entry.nameTokens);
      const oldMatch =
        entry.oldNameTokens.length > 0
          ? matchTokensToField(meaningfulTokens, entry.oldNameTokens)
          : null;

      const chooseName =
        nameMatch.pairs.length >= (oldMatch?.pairs.length ?? 0) &&
        nameMatch.pairs.length > 0;
      const bestMatch = chooseName ? nameMatch : oldMatch;
      if (!bestMatch || bestMatch.pairs.length === 0) continue;

      const distinctiveMatched = bestMatch.pairs.filter(
        (p) => !GENERIC_WORDS.has(p.matched) && !SECTOR_WORDS.has(p.matched),
      );
      if (distinctiveMatched.length === 0) continue;

      const matchedDisplay = bestMatch.matchedWords
        .map((w) => titleCaseWord(w))
        .join(', ');
      const missingDisplay = bestMatch.unmatchedWords
        .map((w) => `"${w}"`)
        .join(', ');

      bestMatch.matchedWords.forEach((w) => summaryMatched.add(titleCaseWord(w)));
      bestMatch.unmatchedWords.forEach((w) => summaryUnmatched.add(w));

      const score =
        200 +
        distinctiveMatched.length * 40 +
        bestMatch.pairs.length * 20 +
        bestMatch.avgScore * 0.1 +
        (chooseName ? 10 : 0);

      const label = chooseName
        ? `Partial match — matched "${matchedDisplay}" (${missingDisplay} not found)`
        : `Partial match in old name — matched "${matchedDisplay}" (${missingDisplay} not found)`;

      fallbackMatches.push({
        company: entry.company,
        score,
        tier: 'partial-fallback',
        label,
        corrections: bestMatch.corrections,
        matchedWords: bestMatch.matchedWords,
        unmatchedWords: bestMatch.unmatchedWords,
        currentNameMatched: chooseName,
        oldNameMatched: !chooseName,
        nameHighlightTerms: chooseName
          ? buildNameHighlights(
              bestMatch.matchedWords,
              typedIndia,
              entry.nameHasIndia,
            )
          : [],
        oldNameHighlightTerms: chooseName
          ? []
          : [...new Set(bestMatch.matchedWords)],
        cinHighlight: null,
      });
    }

    if (fallbackMatches.length > 0) {
      const { stateCounts, statusCounts } = computeFacetCounts(
        fallbackMatches,
        allStates,
        allStatuses,
        selectedStates,
        selectedStatuses,
      );
      const filtered = filterRows(fallbackMatches);
      return {
        mode: filtered.length === 0 ? 'hidden-by-filters' : 'fallback',
        results: sortResults(filtered, input.sort, false),
        totalUnfiltered: fallbackMatches.length,
        didYouMean: null,
        fallbackSummary: {
          matched: [...summaryMatched],
          unmatched: [...summaryUnmatched],
        },
        stateCounts,
        statusCounts,
        truncated,
        query,
      };
    }
  }

  // Case 6: No results — return at most ONE best "Did you mean" suggestion
  const emptyCounts = computeFacetCounts(
    [],
    allStates,
    allStatuses,
    selectedStates,
    selectedStatuses,
  );
  return {
    mode: 'no-results',
    results: [],
    totalUnfiltered: 0,
    didYouMean: findBestSuggestion(index, coreQuery, meaningfulTokens),
    fallbackSummary: null,
    stateCounts: emptyCounts.stateCounts,
    statusCounts: emptyCounts.statusCounts,
    truncated,
    query,
  };
}
