interface EmptyStateProps {
  totalCompanies: number;
  onSelectExample: (query: string) => void;
  onBrowseAll: () => void;
}

const EXAMPLE_SEARCHES = [
  {
    query: 'Zephyrs Electricals',
    why: 'Spelling mistake — corrects to Zephyrus',
  },
  {
    query: 'Everline Foods Pvt Ltd',
    why: 'Former name — finds renamed company',
  },
  {
    query: 'U16488TG1997PTC100685',
    why: 'Full or partial company number (CIN)',
  },
  {
    query: 'Manthan Logistics',
    why: 'Near-twins sharing almost the same name',
  },
] as const;

export function EmptyState({
  totalCompanies,
  onSelectExample,
  onBrowseAll,
}: EmptyStateProps) {
  return (
    <section className="panel-card state-enter" aria-label="Start searching">
      <h1 className="empty-heading">Search Indian company records</h1>
      <p className="empty-lead">
        Look up any of the {totalCompanies} sample companies by current name,
        former name, or company number (CIN). Spelling mistakes,{' '}
        <strong>Pvt Ltd</strong> vs <strong>Private Limited</strong>, and
        missing words like <strong>India</strong> still find the right record
        and explain why it matched.
      </p>

      <p className="examples-label">Try an example search</p>
      <div className="example-grid">
        {EXAMPLE_SEARCHES.map((ex) => (
          <button
            key={ex.query}
            type="button"
            className="example-card"
            onClick={() => onSelectExample(ex.query)}
          >
            <span className="example-query">{ex.query}</span>
            <span className="example-why">{ex.why}</span>
          </button>
        ))}
      </div>

      <div className="empty-actions">
        <button
          type="button"
          className="btn btn-primary"
          onClick={onBrowseAll}
        >
          Browse all {totalCompanies} companies
        </button>
        <span className="empty-footnote">
          Press <kbd className="kbd-inline">/</kbd> anytime to jump to search.
        </span>
      </div>
    </section>
  );
}
