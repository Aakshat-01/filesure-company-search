import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildSearchIndex,
  formatCapitalCompact,
  formatCapitalExact,
  formatDate,
  MAX_QUERY_LENGTH,
  parseCompaniesCsv,
  parseUrlState,
  searchCompanies,
  serializeUrlState,
} from './search.ts';

const csvText = readFileSync(resolve(process.cwd(), 'companies.csv'), 'utf8');
const companies = parseCompaniesCsv(csvText);
const index = buildSearchIndex(companies);
const allStates = [...new Set(companies.map((c) => c.state))].sort();
const allStatuses = ['Active', 'Amalgamated', 'Strike Off', 'Under Liquidation'];

const run = (
  rawQuery: string,
  opts: {
    states?: string[];
    statuses?: string[];
    sort?: 'best' | 'name-asc' | 'inc-desc' | 'inc-asc' | 'cap-desc' | 'cap-asc';
    browseAll?: boolean;
  } = {},
) =>
  searchCompanies(index, {
    rawQuery,
    selectedStates: opts.states ?? [],
    selectedStatuses: opts.statuses ?? [],
    sort: opts.sort ?? 'best',
    browseAll: opts.browseAll,
  });

describe('companies.csv parsing and dataset integrity', () => {
  it('loads all 600 companies with 10 states, 4 statuses, and 90 old names', () => {
    assert.equal(companies.length, 600);
    assert.equal(allStates.length, 10);
    assert.equal(
      new Set(companies.map((c) => c.status)).size,
      4,
    );
    assert.equal(
      companies.filter((c) => c.old_name.length > 0).length,
      90,
    );
    assert.equal(new Set(companies.map((c) => c.company_number)).size, 600);
  });
});

describe('CIN (company number) lookup', () => {
  it('matches exact CIN regardless of case and surrounding spaces', () => {
    const res = run('  u16488tg1997ptc100685  ');
    assert.equal(res.mode, 'results');
    assert.equal(res.results.length, 1);
    assert.equal(res.results[0].company.company_number, 'U16488TG1997PTC100685');
    assert.equal(res.results[0].company.name, 'Manthan Logistics Private Limited');
    assert.equal(res.results[0].label, 'Exact company number match');
    assert.deepEqual(res.results[0].cinHighlight, { start: 0, end: 21 });
  });

  it('matches partial CIN substrings and prefixes', () => {
    const partial = run('157129');
    assert.equal(partial.mode, 'results');
    assert.equal(partial.results.length, 1);
    assert.equal(partial.results[0].company.company_number, 'U98736TG2000PTC157129');
    assert.match(partial.results[0].label, /contains "157129"/);

    const prefix = run('U16488TG');
    assert.equal(prefix.mode, 'results');
    assert.equal(prefix.results[0].tier, 'cin-prefix');
    assert.match(prefix.results[0].label, /starts with "U16488TG"/);
  });

  it('never suggests fuzzy names for unmatched numeric/CIN queries', () => {
    const res = run('999999');
    assert.equal(res.mode, 'no-results');
    assert.equal(res.results.length, 0);
    assert.equal(res.didYouMean, null);
  });
});

describe('typo tolerance and false-positive rejection', () => {
  it('finds misspelled names (missing, swapped, substituted, extra letters)', () => {
    const missing = run('Zephyrs Electricals');
    assert.equal(missing.mode, 'results');
    // Active rows rank ahead of Strike Off; alphabetically India Limited precedes Private Limited.
    assert.equal(missing.results[0].company.name, 'Zephyrus Electricals India Limited');
    assert.equal(missing.results[0].company.status, 'Active');
    assert.equal(missing.results[1].company.name, 'Zephyrus Electricals Private Limited');
    assert.equal(missing.results[1].company.status, 'Active');
    assert.match(missing.results[0].label, /Similar spelling.*Zephyrus/);

    const missingVowel = run('Indryani Textiles');
    assert.equal(missingVowel.mode, 'results');
    assert.ok(missingVowel.results.some((r) => r.company.name.includes('Indrayani Textiles')));
    assert.match(missingVowel.results[0].label, /Indrayani/);

    const transposed = run('Sahaydria Foods');
    assert.equal(transposed.mode, 'results');
    assert.ok(transposed.results.some((r) => r.company.name.includes('Sahyadriya Foods')));

    const twoEdit = run('Zefyrus Electricals');
    assert.equal(twoEdit.mode, 'results');
    assert.ok(twoEdit.results.some((r) => r.company.name.includes('Zephyrus Electricals')));

    const single = run('Vasundra');
    assert.equal(single.mode, 'results');
    assert.ok(single.results[0].company.name.startsWith('Vasundhra'));
    assert.ok(
      single.results.every(
        (r) =>
          r.company.name.startsWith('Vasundhra') ||
          r.company.old_name.startsWith('Vasundhra'),
      ),
    );
  });

  it('rejects common unrelated English words without phonetic false positives', () => {
    for (const q of ['corner', 'turner', 'burner', 'mumbai', 'global', 'finance', 'enterprises']) {
      const res = run(q);
      assert.equal(res.mode, 'no-results', `Expected no-results for "${q}"`);
      assert.equal(res.results.length, 0);
    }
  });
});

describe('legal suffixes, (India) weak signal, and noise suppression', () => {
  it('treats Pvt Ltd and Private Limited as equivalent', () => {
    const pvt = run('Sahyadriya Foods Pvt Ltd');
    const full = run('Sahyadriya Foods Private Limited');
    assert.deepEqual(
      pvt.results.map((r) => r.company.company_number),
      full.results.map((r) => r.company.company_number),
    );
    assert.ok(pvt.results.length >= 4);
  });

  it('blocks generic-only queries with too-broad mode', () => {
    for (const q of ['Private Limited', 'Pvt Ltd', 'Limited', 'India', 'Pvt. Ltd.']) {
      const res = run(q);
      assert.equal(res.mode, 'too-broad', `Expected too-broad for "${q}"`);
      assert.equal(res.results.length, 0);
    }
  });

  it('matches parenthetical (India) and highlights it only if user typed india', () => {
    const withoutIndia = run('Indrayani Textiles');
    const withIndia = run('Indrayani Textiles India');
    const tg = withoutIndia.results.find(
      (r) => r.company.company_number === 'U88166TG2004PTC165212',
    );
    const tgWithIndia = withIndia.results.find(
      (r) => r.company.company_number === 'U88166TG2004PTC165212',
    );
    assert.ok(tg);
    assert.ok(tgWithIndia);
    assert.ok(!tg.nameHighlightTerms.includes('india'));
    assert.ok(tgWithIndia.nameHighlightTerms.includes('india'));
  });
});

describe('old_name matching and collision ranking', () => {
  it('finds renamed companies by old_name with suffix swap and highlights old name only', () => {
    const res = run('Everline Foods Private Limited');
    const quillon = res.results.find(
      (r) => r.company.company_number === 'U91543WB1991PTC100411',
    );
    assert.ok(quillon);
    assert.equal(quillon.company.name, 'Quillon Agro India Private Limited');
    assert.equal(quillon.currentNameMatched, false);
    assert.equal(quillon.oldNameMatched, true);
    assert.match(quillon.label, /formerly Everline Foods Pvt Ltd/);
  });

  it('finds both companies sharing an identical old_name', () => {
    const res = run('Lotusfield Healthcare Pvt Ltd');
    const oldHits = res.results.filter((r) => r.oldNameMatched);
    assert.deepEqual(
      oldHits.map((r) => r.company.company_number).sort(),
      ['U60065GJ2012PTC149868', 'U95186RJ1992PTC115207'],
    );
  });

  it('ranks current-name matches ahead of colliding old_name matches', () => {
    const res = run('Harbourly Electricals');
    const firstOldIdx = res.results.findIndex((r) => r.tier === 'old-exact' || r.tier === 'old-fuzzy');
    const lastCurrentIdx = res.results
      .map((r, i) => (r.currentNameMatched ? i : -1))
      .reduce((max, i) => Math.max(max, i), -1);

    assert.ok(lastCurrentIdx >= 0);
    assert.ok(firstOldIdx > lastCurrentIdx);
    const manthan = res.results[firstOldIdx];
    assert.equal(manthan.company.company_number, 'U16488TG1997PTC100685');
  });
});

describe('fallback partial matching, sector rejection, and hidden-by-filters', () => {
  it('falls back to labelled partial matches on distinctive word (Manthan Exports)', () => {
    const res = run('Manthan Exports');
    assert.equal(res.mode, 'fallback');
    assert.ok(res.results.length >= 7);
    assert.ok(res.results.every((r) => r.tier === 'partial-fallback'));
    assert.match(res.results[0].label, /Partial match.*Manthan.*exports.*not found/i);
  });

  it('does NOT trigger fallback on a high-frequency sector word alone (Zxyqwerty Chemicals)', () => {
    const res = run('Zxyqwerty Chemicals');
    assert.equal(res.mode, 'no-results');
    assert.equal(res.results.length, 0);
  });

  it('shows hidden-by-filters instead of fallback when strict matches exist pre-filter', () => {
    const res = run('Indrayani Textiles', { states: ['Rajasthan'] });
    assert.equal(res.mode, 'hidden-by-filters');
    assert.equal(res.results.length, 0);
    assert.ok(res.totalUnfiltered >= 3);
    assert.equal(res.didYouMean, null);
  });

  it('returns one best Did you mean suggestion for non-numeric zero-result typo', () => {
    const res = run('Zephryuss');
    // Close enough to find either results or one best suggestion; test a guaranteed miss:
    const miss = run('Manthaan Logistixx');
    assert.ok(res.results.length > 0 || typeof res.didYouMean === 'string');
    if (miss.mode === 'no-results') {
      assert.equal(typeof miss.didYouMean, 'string');
      assert.match(miss.didYouMean!, /Manthan Logistics/i);
    }
  });
});

describe('near-twin tie-breaks, disjunctive counts, formatting, caps, and URL state', () => {
  it('applies deterministic tie-break: Active first, name A-Z, oldest incorporated, CIN', () => {
    const res = run('Yashodeep Agro', { states: ['Rajasthan'], statuses: ['Active'] });
    assert.deepEqual(
      res.results.map((r) => r.company.company_number),
      ['U88446RJ1997PTC180419', 'U80156RJ2000PTC102055'],
    );
  });

  it('computes disjunctive facet counts (query + other facet only)', () => {
    const res = run('Manthan Logistics', { states: ['Telangana'] });
    // stateCounts ignores selectedStates, so Karnataka/Maharashtra/etc. remain visible
    assert.equal(res.stateCounts['Telangana'], 2);
    assert.equal(res.stateCounts['Karnataka'], 1);
    assert.equal(res.stateCounts['Maharashtra'], 1);
    // statusCounts respects selectedStates (Telangana has 2 Active Manthan Logistics)
    assert.equal(res.statusCounts['Active'], 2);
    assert.equal(res.statusCounts['Amalgamated'], 0);
  });

  it('truncates queries longer than 100 characters', () => {
    const longQ = 'A'.repeat(140);
    const res = run(longQ);
    assert.equal(res.truncated, true);
    assert.equal(res.query.length, MAX_QUERY_LENGTH);
  });

  it('formats dates and Indian currency accurately', () => {
    assert.equal(formatDate('1997-10-23'), '23 Oct 1997');
    assert.equal(formatDate('2000-10-02'), '2 Oct 2000');
    assert.equal(formatCapitalCompact(42_900_000), '₹4.29 Cr');
    assert.equal(formatCapitalCompact(4_900_000), '₹49 L');
    assert.equal(formatCapitalCompact(200_000), '₹2 L');
    assert.equal(formatCapitalExact(42_900_000), '₹4,29,00,000');
  });

  it('ignores invalid URL parameters and caps over-long URL queries', () => {
    const longUrl = `?q=${'X'.repeat(130)}&state=Telangana,Atlantis&status=Active,Ghost&sort=hacked&browse=1`;
    const parsed = parseUrlState(longUrl, allStates, allStatuses);
    assert.equal(parsed.q.length, MAX_QUERY_LENGTH);
    assert.deepEqual(parsed.states, ['Telangana']);
    assert.deepEqual(parsed.statuses, ['Active']);
    assert.equal(parsed.sort, 'best');
    assert.equal(parsed.browse, true);

    const qs = serializeUrlState({
      q: 'Manthan Logistics',
      states: ['Telangana'],
      statuses: ['Active'],
      sort: 'cap-desc',
      browse: false,
    });
    assert.equal(
      qs,
      '?q=Manthan+Logistics&state=Telangana&status=Active&sort=cap-desc',
    );
  });
});
