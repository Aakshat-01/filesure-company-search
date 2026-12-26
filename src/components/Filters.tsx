interface FiltersContentProps {
  states: readonly string[];
  statuses: readonly string[];
  selectedStates: readonly string[];
  selectedStatuses: readonly string[];
  stateCounts: Record<string, number>;
  statusCounts: Record<string, number>;
  onToggleState: (state: string) => void;
  onToggleStatus: (status: string) => void;
  onClearAll: () => void;
  showHeader?: boolean;
}

export function FiltersContent({
  states,
  statuses,
  selectedStates,
  selectedStatuses,
  stateCounts,
  statusCounts,
  onToggleState,
  onToggleStatus,
  onClearAll,
  showHeader = true,
}: FiltersContentProps) {
  const hasFilters = selectedStates.length > 0 || selectedStatuses.length > 0;
  const stateSet = new Set(selectedStates);
  const statusSet = new Set(selectedStatuses);

  return (
    <>
      {showHeader && (
        <div className="filters-header">
          <h2 className="filters-title">Filters</h2>
          {hasFilters && (
            <button type="button" className="link-btn" onClick={onClearAll}>
              Clear all
            </button>
          )}
        </div>
      )}

      <div className="filter-group">
        <h3 className="filter-group-title">Status</h3>
        <ul className="filter-list">
          {statuses.map((status) => {
            const checked = statusSet.has(status);
            const count = statusCounts[status] ?? 0;
            return (
              <li key={status}>
                <label
                  className={`filter-option${checked ? ' filter-option-checked' : ''}${count === 0 && !checked ? ' filter-option-zero' : ''}`}
                >
                  <span className="filter-option-left">
                    <input
                      type="checkbox"
                      className="filter-checkbox"
                      checked={checked}
                      onChange={() => onToggleStatus(status)}
                    />
                    <span className="filter-label">{status}</span>
                  </span>
                  <span className="filter-count tabular">{count}</span>
                </label>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="filter-group">
        <h3 className="filter-group-title">State</h3>
        <ul className="filter-list">
          {states.map((state) => {
            const checked = stateSet.has(state);
            const count = stateCounts[state] ?? 0;
            return (
              <li key={state}>
                <label
                  className={`filter-option${checked ? ' filter-option-checked' : ''}${count === 0 && !checked ? ' filter-option-zero' : ''}`}
                >
                  <span className="filter-option-left">
                    <input
                      type="checkbox"
                      className="filter-checkbox"
                      checked={checked}
                      onChange={() => onToggleState(state)}
                    />
                    <span className="filter-label">{state}</span>
                  </span>
                  <span className="filter-count tabular">{count}</span>
                </label>
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}
