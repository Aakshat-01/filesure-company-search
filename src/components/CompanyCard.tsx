import { forwardRef } from 'react';
import {
  formatCapitalCompact,
  formatDate,
  type CompanyStatus,
  type SearchResult,
} from '../search';
import { HighlightText } from './HighlightText';

export function statusClassName(status: CompanyStatus): string {
  switch (status) {
    case 'Active':
      return 'status-pill status-active';
    case 'Amalgamated':
      return 'status-pill status-amalgamated';
    case 'Strike Off':
      return 'status-pill status-strike';
    case 'Under Liquidation':
      return 'status-pill status-liq';
  }
}

interface CompanyCardProps {
  result: SearchResult;
  isActive: boolean;
  onOpen: (companyNumber: string) => void;
}

export const CompanyCard = forwardRef<HTMLButtonElement, CompanyCardProps>(
  function CompanyCard({ result, isActive, onOpen }, ref) {
    const { company } = result;
    const isPartial = result.tier === 'partial-fallback';

    return (
      <button
        ref={ref}
        type="button"
        className={`company-card${isActive ? ' kb-active' : ''}`}
        onClick={() => onOpen(company.company_number)}
        aria-label={`View details for ${company.name}, ${company.state}, ${company.status}, CIN ${company.company_number}`}
      >
        <div className="card-top">
          <div className="card-title-group">
            <h2 className="card-name">
              <HighlightText
                text={company.name}
                terms={result.currentNameMatched ? result.nameHighlightTerms : []}
              />
            </h2>

            {company.old_name && (
              <p className="card-old-name">
                <span className="card-old-label">formerly </span>
                <HighlightText
                  text={company.old_name}
                  terms={result.oldNameMatched ? result.oldNameHighlightTerms : []}
                />
              </p>
            )}
          </div>

          <span className={statusClassName(company.status)}>
            <span className="status-dot" aria-hidden="true" />
            {company.status}
          </span>
        </div>

        {result.label && (
          <div
            className={`card-reason${isPartial ? ' card-reason-partial' : ''}`}
          >
            {result.label}
          </div>
        )}

        <dl className="card-facts">
          <div className="fact">
            <dt>State</dt>
            <dd>{company.state}</dd>
          </div>
          <div className="fact">
            <dt>Incorporated</dt>
            <dd className="tabular">{formatDate(company.incorporated)}</dd>
          </div>
          <div className="fact">
            <dt>Paid-up capital</dt>
            <dd className="tabular">
              {formatCapitalCompact(company.paid_up_capital_inr)}
            </dd>
          </div>
          <div className="fact card-fact-cin-cell">
            <dt>Company number</dt>
            <dd className="fact-cin">
              <HighlightText
                text={company.company_number}
                span={result.cinHighlight}
              />
            </dd>
          </div>
        </dl>
      </button>
    );
  },
);
