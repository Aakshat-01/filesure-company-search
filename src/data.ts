import companiesCsv from '../companies.csv?raw';
import { buildSearchIndex, parseCompaniesCsv } from './search.ts';

export const COMPANIES = parseCompaniesCsv(companiesCsv);
export const SEARCH_INDEX = buildSearchIndex(COMPANIES);
export const STATES = [...new Set(COMPANIES.map((c) => c.state))].sort((a, b) =>
  a.localeCompare(b),
);
export const STATUSES = ['Active', 'Amalgamated', 'Strike Off', 'Under Liquidation'] as const;
