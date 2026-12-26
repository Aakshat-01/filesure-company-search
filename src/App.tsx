import { useEffect, useMemo, useRef, useState } from 'react';
import { COMPANIES, SEARCH_INDEX, STATES, STATUSES } from './data';
import {
  DEBOUNCE_MS,
  MAX_QUERY_LENGTH,
  PAGE_BATCH_SIZE,
  parseUrlState,
  searchCompanies,
  serializeUrlState,
  type Company,
  type SortOption,
} from './search';
import { CompanyCard } from './components/CompanyCard';
import { DetailDrawer } from './components/DetailDrawer';
import { EmptyState } from './components/EmptyState';
import { FiltersContent } from './components/Filters';

const SORT_OPTIONS: ReadonlyArray<{ value: SortOption; label: string }> = [
  { value: 'best', label: 'Best match' },
  { value: 'name-asc', label: 'Name (A–Z)' },
  { value: 'inc-desc', label: 'Incorporated (newest)' },
  { value: 'inc-asc', label: 'Incorporated (oldest)' },
  { value: 'cap-desc', label: 'Capital (highest)' },
  { value: 'cap-asc', label: 'Capital (lowest)' },
];

const SHEET_EXIT_MS = 200;

function readInitialUrlState() {
  const rawParams = new URLSearchParams(window.location.search);
  const urlTruncated = (rawParams.get('q') ?? '').length > MAX_QUERY_LENGTH;
  const parsed = parseUrlState(window.location.search, STATES, STATUSES);
  return { parsed, urlTruncated };
}

export default function App() {
  const initial = useMemo(readInitialUrlState, []);

  const [rawInput, setRawInput] = useState<string>(initial.parsed.q);
  const [debouncedQuery, setDebouncedQuery] = useState<string>(initial.parsed.q);
  const [wasTruncated, setWasTruncated] = useState<boolean>(initial.urlTruncated);
  const [selectedStates, setSelectedStates] = useState<string[]>(initial.parsed.states);
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>(initial.parsed.statuses);
  const [sort, setSort] = useState<SortOption>(initial.parsed.sort);
  const [browseAll, setBrowseAll] = useState<boolean>(initial.parsed.browse);
  const [visibleCount, setVisibleCount] = useState<number>(PAGE_BATCH_SIZE);
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [openCompany, setOpenCompany] = useState<Company | null>(null);

  // Mobile filter sheet state with symmetric exit animation
  const [filterSheetOpen, setFilterSheetOpen] = useState<boolean>(false);
  const [filterSheetRendered, setFilterSheetRendered] = useState<boolean>(false);
  const [filterSheetPhase, setFilterSheetPhase] = useState<'enter' | 'open' | 'closing'>('enter');

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const cardRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const lastOpenedCinRef = useRef<string | null>(null);
  const filterBtnRef = useRef<HTMLButtonElement | null>(null);

  // Debounce free-text typing (140ms) without delaying explicit clicks
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(rawInput);
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [rawInput]);

  // Run pure search engine synchronously on memoized index
  const response = useMemo(
    () =>
      searchCompanies(SEARCH_INDEX, {
        rawQuery: debouncedQuery,
        selectedStates,
        selectedStatuses,
        sort,
        browseAll,
      }),
    [debouncedQuery, selectedStates, selectedStatuses, sort, browseAll],
  );

  // Reset pagination & keyboard highlight when result query/filters/sort change
  useEffect(() => {
    setVisibleCount(PAGE_BATCH_SIZE);
    setActiveIndex(-1);
  }, [debouncedQuery, selectedStates, selectedStatuses, sort, browseAll]);

  // Keep shareable URL query parameters in sync (subpath-safe via replaceState)
  useEffect(() => {
    const qs = serializeUrlState({
      q: debouncedQuery,
      states: selectedStates,
      statuses: selectedStatuses,
      sort,
      browse: browseAll,
    });
    const nextUrl = `${window.location.pathname}${qs}`;
    if (nextUrl !== `${window.location.pathname}${window.location.search}`) {
      window.history.replaceState(null, '', nextUrl);
    }
  }, [debouncedQuery, selectedStates, selectedStatuses, sort, browseAll]);

  // Lock background scroll while drawer or mobile filter sheet is open
  useEffect(() => {
    document.body.classList.toggle('scroll-locked', Boolean(openCompany || filterSheetOpen));
    return () => {
      document.body.classList.remove('scroll-locked');
    };
  }, [openCompany, filterSheetOpen]);

  // Mobile filter sheet mount / exit choreography
  useEffect(() => {
    if (filterSheetOpen) {
      setFilterSheetRendered(true);
      setFilterSheetPhase('enter');
      const raf = requestAnimationFrame(() => setFilterSheetPhase('open'));
      return () => cancelAnimationFrame(raf);
    }
    if (filterSheetRendered) {
      setFilterSheetPhase('closing');
      const timer = window.setTimeout(() => {
        setFilterSheetRendered(false);
        filterBtnRef.current?.focus();
      }, SHEET_EXIT_MS);
      return () => window.clearTimeout(timer);
    }
  }, [filterSheetOpen, filterSheetRendered]);

  const visibleResults = response.results.slice(0, visibleCount);
  const hasActiveFilters = selectedStates.length > 0 || selectedStatuses.length > 0;
  const activeFilterCount = selectedStates.length + selectedStatuses.length;
  const showSidebar = response.mode !== 'empty';
  const showTruncatedNotice = wasTruncated || response.truncated;

  const openCompanyByCin = (cin: string) => {
    const match = COMPANIES.find((c) => c.company_number === cin) ?? null;
    if (!match) return;
    lastOpenedCinRef.current = cin;
    setOpenCompany(match);
  };

  const closeDrawer = () => {
    const restoreCin = lastOpenedCinRef.current;
    setOpenCompany(null);
    if (restoreCin) {
      requestAnimationFrame(() => {
        cardRefs.current.get(restoreCin)?.focus();
      });
    }
  };

  // Global keyboard shortcuts: /, ArrowDown, ArrowUp, Enter, Esc
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const inEditable =
        tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable;

      if (e.key === 'Escape') {
        if (openCompany) {
          e.preventDefault();
          closeDrawer();
          return;
        }
        if (filterSheetOpen) {
          e.preventDefault();
          setFilterSheetOpen(false);
          return;
        }
        if (activeIndex >= 0) {
          setActiveIndex(-1);
        } else if (document.activeElement === searchInputRef.current) {
          searchInputRef.current?.blur();
        }
        return;
      }

      if (openCompany || filterSheetOpen) return;

      if (e.key === '/' && !inEditable && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      if (e.key === 'ArrowDown' && visibleResults.length > 0) {
        if (tag === 'select') return;
        e.preventDefault();
        setActiveIndex((prev) => {
          const next = prev < visibleResults.length - 1 ? prev + 1 : 0;
          const cin = visibleResults[next]?.company.company_number;
          if (cin) {
            cardRefs.current.get(cin)?.scrollIntoView({ block: 'nearest' });
          }
          return next;
        });
        return;
      }

      if (e.key === 'ArrowUp' && visibleResults.length > 0) {
        if (tag === 'select') return;
        e.preventDefault();
        setActiveIndex((prev) => {
          const next = prev > 0 ? prev - 1 : visibleResults.length - 1;
          const cin = visibleResults[next]?.company.company_number;
          if (cin) {
            cardRefs.current.get(cin)?.scrollIntoView({ block: 'nearest' });
          }
          return next;
        });
        return;
      }

      if (
        e.key === 'Enter' &&
        activeIndex >= 0 &&
        activeIndex < visibleResults.length &&
        document.activeElement === searchInputRef.current
      ) {
        e.preventDefault();
        openCompanyByCin(visibleResults[activeIndex].company.company_number);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openCompany, filterSheetOpen, visibleResults, activeIndex]);

  const applyImmediateQuery = (nextQuery: string) => {
    const capped = nextQuery.slice(0, MAX_QUERY_LENGTH);
    setWasTruncated(nextQuery.length > MAX_QUERY_LENGTH);
    setRawInput(capped);
    setDebouncedQuery(capped);
    setBrowseAll(false);
    setSort('best');
  };

  const handleInputChange = (value: string) => {
    if (value.length > MAX_QUERY_LENGTH) {
      setWasTruncated(true);
      setRawInput(value.slice(0, MAX_QUERY_LENGTH));
      return;
    }
    setWasTruncated(false);
    setRawInput(value);
  };

  const handleClearQuery = () => {
    setRawInput('');
    setDebouncedQuery('');
    setWasTruncated(false);
    searchInputRef.current?.focus();
  };

  const handleToggleState = (state: string) => {
    setSelectedStates((prev) =>
      prev.includes(state) ? prev.filter((s) => s !== state) : [...prev, state],
    );
  };

  const handleToggleStatus = (status: string) => {
    setSelectedStatuses((prev) =>
      prev.includes(status) ? prev.filter((s) => s !== status) : [...prev, status],
    );
  };

  const handleClearFilters = () => {
    setSelectedStates([]);
    setSelectedStatuses([]);
  };

  const handleResetHome = () => {
    setRawInput('');
    setDebouncedQuery('');
    setWasTruncated(false);
    setSelectedStates([]);
    setSelectedStatuses([]);
    setSort('best');
    setBrowseAll(false);
    setOpenCompany(null);
  };

  const handleBrowseAll = () => {
    setRawInput('');
    setDebouncedQuery('');
    setWasTruncated(false);
    setBrowseAll(true);
  };

  // Polite screen-reader status line
  const liveAnnouncement = useMemo(() => {
    switch (response.mode) {
      case 'empty':
        return '';
      case 'browse':
        return `Showing ${response.results.length} ${response.results.length === 1 ? 'company' : 'companies'}.`;
      case 'results':
        return `${response.results.length} ${response.results.length === 1 ? 'result' : 'results'} found for ${response.query.trim()}.`;
      case 'fallback':
        return `No exact match for all words. Showing ${response.results.length} partial ${response.results.length === 1 ? 'match' : 'matches'}.`;
      case 'too-broad':
        return 'Search term is too broad. Enter a specific company name or company number.';
      case 'hidden-by-filters':
        return `${response.totalUnfiltered} matching companies are hidden by your active filters.`;
      case 'no-results':
        return response.didYouMean
          ? `No companies matched ${response.query.trim()}. Did you mean ${response.didYouMean}?`
          : `No companies matched ${response.query.trim()}.`;
    }
  }, [response]);

  const resultWord = response.results.length === 1 ? 'result' : 'results';

  return (
    <div className="app-shell">
      <header className="site-header">
        <div className="header-inner">
          <div className="brand-row">
            <button
              type="button"
              className="brand-button"
              onClick={handleResetHome}
              aria-label="FileSure Company Search home"
            >
              <svg
                className="brand-mark"
                viewBox="0 0 32 32"
                fill="none"
                aria-hidden="true"
              >
                <rect width="32" height="32" rx="8" fill="#0F1B33" />
                <path
                  d="M9 9h14v3.5H13v4h8v3.5h-8V24H9V9z"
                  fill="#FFFFFF"
                />
                <circle cx="22.5" cy="22.5" r="3" fill="#5B3FD9" />
              </svg>
              <span className="brand-text">
                <span className="brand-name">FileSure</span>
                <span className="brand-divider" aria-hidden="true" />
                <span className="brand-product">Company Search</span>
              </span>
            </button>
            <span className="header-meta tabular">
              {COMPANIES.length} sample records
            </span>
          </div>

          <div className="search-bar-wrap">
            <svg
              className="search-icon"
              viewBox="0 0 20 20"
              fill="none"
              aria-hidden="true"
            >
              <circle
                cx="9"
                cy="9"
                r="6"
                stroke="currentColor"
                strokeWidth="1.75"
              />
              <path
                d="M13.5 13.5L17 17"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
              />
            </svg>

            <label htmlFor="company-search-input" className="sr-only">
              Search by company name, former name, or company number
            </label>
            <input
              ref={searchInputRef}
              id="company-search-input"
              type="text"
              inputMode="search"
              autoComplete="off"
              spellCheck={false}
              className="search-input"
              placeholder="Search by company name, former name, or CIN"
              value={rawInput}
              onChange={(e) => handleInputChange(e.target.value)}
            />

            <div className="search-right-controls">
              {rawInput.length > 0 && (
                <button
                  type="button"
                  className="search-clear-btn"
                  onClick={handleClearQuery}
                  aria-label="Clear search"
                >
                  <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <path
                      d="M5 5l10 10M15 5L5 15"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                    />
                  </svg>
                </button>
              )}
              <kbd className="kbd-hint" aria-hidden="true">
                /
              </kbd>
            </div>
          </div>

          {showTruncatedNotice && (
            <p className="cap-notice" role="status">
              Search input is limited to {MAX_QUERY_LENGTH} characters. Extra
              characters were trimmed.
            </p>
          )}
        </div>
      </header>

      <div aria-live="polite" className="sr-only">
        {liveAnnouncement}
      </div>

      <main className={`workspace${showSidebar ? '' : ' workspace-empty'}`}>
        {showSidebar && (
          <aside className="filters-sidebar" aria-label="Filter companies">
            <FiltersContent
              states={STATES}
              statuses={STATUSES}
              selectedStates={selectedStates}
              selectedStatuses={selectedStatuses}
              stateCounts={response.stateCounts}
              statusCounts={response.statusCounts}
              onToggleState={handleToggleState}
              onToggleStatus={handleToggleStatus}
              onClearAll={handleClearFilters}
            />
          </aside>
        )}

        <div className="main-column">
          {response.mode === 'empty' && (
            <EmptyState
              totalCompanies={COMPANIES.length}
              onSelectExample={applyImmediateQuery}
              onBrowseAll={handleBrowseAll}
            />
          )}

          {response.mode !== 'empty' && (
            <>
              <div className="results-toolbar">
                <p className="results-summary tabular">
                  {response.mode === 'browse' && (
                    <>
                      <strong>{response.results.length}</strong>{' '}
                      {response.results.length === 1 ? 'company' : 'companies'}
                      {hasActiveFilters ? ' matching filters' : ' in dataset'}
                    </>
                  )}
                  {response.mode === 'results' && (
                    <>
                      <strong>{response.results.length}</strong> {resultWord}{' '}
                      for “{response.query.trim()}”
                    </>
                  )}
                  {response.mode === 'fallback' && (
                    <>
                      <strong>{response.results.length}</strong> partial{' '}
                      {response.results.length === 1 ? 'match' : 'matches'} for
                      “{response.query.trim()}”
                    </>
                  )}
                  {response.mode === 'too-broad' && (
                    <>Too broad — add a company name or CIN</>
                  )}
                  {response.mode === 'hidden-by-filters' && (
                    <>
                      <strong>0</strong> {resultWord} with current filters
                    </>
                  )}
                  {response.mode === 'no-results' && (
                    <>
                      <strong>0</strong> {resultWord} for “
                      {response.query.trim()}”
                    </>
                  )}
                </p>

                <div className="toolbar-controls">
                  <button
                    ref={filterBtnRef}
                    type="button"
                    className="mobile-filter-btn"
                    onClick={() => setFilterSheetOpen(true)}
                  >
                    <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                      <path
                        d="M3 5h14M6 10h8M8.5 15h3"
                        stroke="currentColor"
                        strokeWidth="1.7"
                        strokeLinecap="round"
                      />
                    </svg>
                    Filters
                    {activeFilterCount > 0 && (
                      <span className="filter-badge tabular">
                        {activeFilterCount}
                      </span>
                    )}
                  </button>

                  {(response.mode === 'results' ||
                    response.mode === 'browse' ||
                    response.mode === 'fallback') && (
                    <label className="sort-label">
                      <span className="sr-only">Sort results</span>
                      <select
                        className="sort-select"
                        value={sort}
                        onChange={(e) => setSort(e.target.value as SortOption)}
                        aria-label="Sort results"
                      >
                        {SORT_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              </div>

              {hasActiveFilters && (
                <div className="active-chips" aria-label="Active filters">
                  {selectedStatuses.map((status) => (
                    <button
                      key={`st-${status}`}
                      type="button"
                      className="filter-chip"
                      onClick={() => handleToggleStatus(status)}
                      aria-label={`Remove status filter ${status}`}
                    >
                      {status}
                      <span aria-hidden="true">×</span>
                    </button>
                  ))}
                  {selectedStates.map((state) => (
                    <button
                      key={`state-${state}`}
                      type="button"
                      className="filter-chip"
                      onClick={() => handleToggleState(state)}
                      aria-label={`Remove state filter ${state}`}
                    >
                      {state}
                      <span aria-hidden="true">×</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    className="link-btn"
                    onClick={handleClearFilters}
                  >
                    Clear filters
                  </button>
                </div>
              )}

              {response.mode === 'fallback' && response.fallbackSummary && (
                <div className="banner banner-amber state-enter" role="status">
                  No exact match for all words. Showing partial matches for{' '}
                  <strong>
                    {response.fallbackSummary.matched.join(', ')}
                  </strong>{' '}
                  (
                  {response.fallbackSummary.unmatched
                    .map((w) => `“${w}”`)
                    .join(', ')}{' '}
                  not found).
                </div>
              )}

              {(response.mode === 'results' ||
                response.mode === 'browse' ||
                response.mode === 'fallback') && (
                <div key={response.mode} className="state-enter">
                  <ul className="results-list">
                    {visibleResults.map((result, idx) => {
                      const cin = result.company.company_number;
                      return (
                        <li key={cin}>
                          <CompanyCard
                            ref={(el) => {
                              if (el) {
                                cardRefs.current.set(cin, el);
                              } else {
                                cardRefs.current.delete(cin);
                              }
                            }}
                            result={result}
                            isActive={idx === activeIndex}
                            onOpen={openCompanyByCin}
                          />
                        </li>
                      );
                    })}
                  </ul>

                  <div className="pagination-bar">
                    <p className="pagination-text tabular">
                      Showing {visibleResults.length} of{' '}
                      {response.results.length}{' '}
                      {response.results.length === 1 ? 'company' : 'companies'}
                    </p>
                    {visibleResults.length < response.results.length && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() =>
                          setVisibleCount((prev) => prev + PAGE_BATCH_SIZE)
                        }
                      >
                        Show more
                      </button>
                    )}
                  </div>
                </div>
              )}

              {response.mode === 'too-broad' && (
                <section className="panel-card state-enter">
                  <h1 className="empty-heading">Add a more specific name</h1>
                  <p className="empty-lead" style={{ marginBottom: 0 }}>
                    Words like <strong>Private</strong>,{' '}
                    <strong>Limited</strong>, <strong>Pvt Ltd</strong>, and{' '}
                    <strong>India</strong> appear across hundreds of companies.
                    Enter the company’s brand name (for example,{' '}
                    <strong>Manthan Logistics</strong>) or paste its company
                    number (CIN).
                  </p>
                  <div className="panel-actions">
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => applyImmediateQuery('Manthan Logistics')}
                    >
                      Try Manthan Logistics
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={handleBrowseAll}
                    >
                      Browse all {COMPANIES.length} companies
                    </button>
                  </div>
                </section>
              )}

              {response.mode === 'hidden-by-filters' && (
                <section className="panel-card state-enter">
                  <h1 className="empty-heading">
                    Matches are hidden by your filters
                  </h1>
                  <p className="empty-lead" style={{ marginBottom: 0 }}>
                    <strong>
                      {response.totalUnfiltered}{' '}
                      {response.totalUnfiltered === 1 ? 'company' : 'companies'}
                    </strong>{' '}
                    matched “{response.query.trim()}”, but none match your
                    selected state or status filters.
                  </p>
                  <div className="panel-actions">
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={handleClearFilters}
                    >
                      Clear filters to show {response.totalUnfiltered}
                    </button>
                  </div>
                </section>
              )}

              {response.mode === 'no-results' && (
                <section className="panel-card state-enter">
                  <h1 className="empty-heading">
                    No companies matched “{response.query.trim()}”
                  </h1>
                  <p className="empty-lead" style={{ marginBottom: 0 }}>
                    Nothing in the {COMPANIES.length} sample records matched
                    this search.
                  </p>

                  {response.didYouMean && (
                    <p className="did-you-mean">
                      Did you mean{' '}
                      <button
                        type="button"
                        className="link-btn"
                        style={{ fontSize: '15px', fontWeight: 600 }}
                        onClick={() => applyImmediateQuery(response.didYouMean!)}
                      >
                        {response.didYouMean}
                      </button>
                      ?
                    </p>
                  )}

                  <ul className="next-steps-list">
                    <li>Try fewer words, or drop the legal suffix.</li>
                    <li>Search by the company’s former name from an older document.</li>
                    <li>Paste all or part of the 21-character company number (CIN).</li>
                    {hasActiveFilters && (
                      <li>Clear active state or status filters to widen results.</li>
                    )}
                  </ul>

                  <div className="panel-actions">
                    {hasActiveFilters && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={handleClearFilters}
                      >
                        Clear filters
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={handleBrowseAll}
                    >
                      Browse all {COMPANIES.length} companies
                    </button>
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </main>

      <footer className="site-footer">
        Sample registry search built with 600 synthetic Indian company records
        from <code>companies.csv</code>. No backend or live MCA data.
      </footer>

      {/* Mobile filter slide-in sheet */}
      {filterSheetRendered && (
        <>
          <div
            className={`filter-sheet-backdrop${filterSheetPhase === 'open' ? ' open' : ''}`}
            aria-hidden="true"
            onClick={() => setFilterSheetOpen(false)}
          />
          <div
            className={`filter-sheet${filterSheetPhase === 'open' ? ' open' : ''}${filterSheetPhase === 'closing' ? ' closing' : ''}`}
            role="dialog"
            aria-modal="true"
            aria-label="Filter companies"
          >
            <div className="filter-sheet-head">
              <h2 className="filters-title">Filters</h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setFilterSheetOpen(false)}
                aria-label="Close filters"
              >
                <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <path
                    d="M5 5l10 10M15 5L5 15"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
            </div>
            <div className="filter-sheet-body">
              <FiltersContent
                states={STATES}
                statuses={STATUSES}
                selectedStates={selectedStates}
                selectedStatuses={selectedStatuses}
                stateCounts={response.stateCounts}
                statusCounts={response.statusCounts}
                onToggleState={handleToggleState}
                onToggleStatus={handleToggleStatus}
                onClearAll={handleClearFilters}
                showHeader={false}
              />
            </div>
            <div className="filter-sheet-foot">
              {hasActiveFilters && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleClearFilters}
                >
                  Clear all
                </button>
              )}
              <button
                type="button"
                className="btn btn-primary btn-full"
                onClick={() => setFilterSheetOpen(false)}
              >
                Show {response.results.length}{' '}
                {response.results.length === 1 ? 'result' : 'results'}
              </button>
            </div>
          </div>
        </>
      )}

      <DetailDrawer company={openCompany} onClose={closeDrawer} />
    </div>
  );
}
