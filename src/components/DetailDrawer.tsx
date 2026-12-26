import { useEffect, useRef, useState } from 'react';
import {
  formatCapitalCompact,
  formatCapitalExact,
  formatDate,
  type Company,
} from '../search';
import { statusClassName } from './CompanyCard';

interface DetailDrawerProps {
  company: Company | null;
  onClose: () => void;
}

const EXIT_DURATION_MS = 220;

export function DetailDrawer({ company, onClose }: DetailDrawerProps) {
  const [renderedCompany, setRenderedCompany] = useState<Company | null>(company);
  const [phase, setPhase] = useState<'enter' | 'open' | 'closing'>('enter');
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');

  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const cinRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (company) {
      setRenderedCompany((prev) => {
        if (prev?.company_number === company.company_number) return prev;
        return company;
      });
      setCopyState('idle');
      setPhase('enter');
      const raf = requestAnimationFrame(() => {
        setPhase('open');
        closeBtnRef.current?.focus();
      });
      return () => cancelAnimationFrame(raf);
    }

    setPhase('closing');
    const timer = window.setTimeout(() => {
      setRenderedCompany(null);
    }, EXIT_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [company]);

  if (!renderedCompany) return null;

  const isOpen = phase === 'open';
  const isClosing = phase === 'closing';

  const handleCopyCin = async () => {
    const cin = renderedCompany.company_number;
    try {
      if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
        throw new Error('Clipboard API unavailable');
      }
      await navigator.clipboard.writeText(cin);
      setCopyState('copied');
      window.setTimeout(() => setCopyState('idle'), 2000);
    } catch {
      // Locked fallback: select the CIN text and instruct manual copy.
      if (cinRef.current) {
        const range = document.createRange();
        range.selectNodeContents(cinRef.current);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
      }
      setCopyState('failed');
    }
  };

  return (
    <>
      <div
        className={`drawer-backdrop${isOpen ? ' open' : ''}`}
        aria-hidden="true"
        onClick={onClose}
      />
      <div
        className={`drawer-panel${isOpen ? ' open' : ''}${isClosing ? ' closing' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="detail-drawer-title"
      >
        <header className="drawer-header">
          <div className="drawer-title-wrap">
            <span className={statusClassName(renderedCompany.status)}>
              <span className="status-dot" aria-hidden="true" />
              {renderedCompany.status}
            </span>
            <h2 id="detail-drawer-title" className="drawer-title">
              {renderedCompany.name}
            </h2>
            {renderedCompany.old_name && (
              <p className="drawer-old-name">
                formerly {renderedCompany.old_name}
              </p>
            )}
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close company details"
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
        </header>

        <div className="drawer-body">
          <div className="cin-box">
            <span className="cin-box-label">Company number (CIN)</span>
            <div className="cin-box-row">
              <code ref={cinRef} className="cin-value">
                {renderedCompany.company_number}
              </code>
              <button
                type="button"
                className={`copy-btn${copyState === 'copied' ? ' copy-btn-copied' : ''}`}
                onClick={handleCopyCin}
              >
                {copyState === 'copied' ? (
                  <>
                    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                      <path
                        d="M3.5 8.5l3 3 6-6.5"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                    Copied
                  </>
                ) : (
                  <>
                    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                      <rect
                        x="5.5"
                        y="5.5"
                        width="8"
                        height="8"
                        rx="1.5"
                        stroke="currentColor"
                        strokeWidth="1.4"
                      />
                      <path
                        d="M10.5 5.5V3.75A1.25 1.25 0 0 0 9.25 2.5h-5.5A1.25 1.25 0 0 0 2.5 3.75v5.5a1.25 1.25 0 0 0 1.25 1.25H5.5"
                        stroke="currentColor"
                        strokeWidth="1.4"
                      />
                    </svg>
                    Copy number
                  </>
                )}
              </button>
            </div>
            {copyState === 'failed' && (
              <p className="copy-error" role="alert">
                copy failed — copy it manually
              </p>
            )}
          </div>

          <dl className="drawer-dl">
            <div className="drawer-row">
              <dt>Registered name</dt>
              <dd>{renderedCompany.name}</dd>
            </div>
            {renderedCompany.old_name && (
              <div className="drawer-row">
                <dt>Former name</dt>
                <dd>{renderedCompany.old_name}</dd>
              </div>
            )}
            <div className="drawer-row">
              <dt>Status</dt>
              <dd>{renderedCompany.status}</dd>
            </div>
            <div className="drawer-row">
              <dt>State of registration</dt>
              <dd>{renderedCompany.state}</dd>
            </div>
            <div className="drawer-row">
              <dt>Date of incorporation</dt>
              <dd className="tabular">{formatDate(renderedCompany.incorporated)}</dd>
            </div>
            <div className="drawer-row">
              <dt>Paid-up capital</dt>
              <dd className="tabular">
                {formatCapitalCompact(renderedCompany.paid_up_capital_inr)}
                <span className="capital-sub tabular">
                  {formatCapitalExact(renderedCompany.paid_up_capital_inr)}
                </span>
              </dd>
            </div>
          </dl>

          <p className="drawer-note">
            Sample dataset record supplied for the FileSure company search
            exercise. Only the 7 columns present in <code>companies.csv</code>{' '}
            are shown.
          </p>
        </div>
      </div>
    </>
  );
}
