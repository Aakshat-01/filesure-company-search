import type { TextSpan } from '../search';

interface HighlightTextProps {
  text: string;
  terms?: readonly string[];
  span?: TextSpan | null;
}

/**
 * Safely renders text with <mark> highlights for matched words or a CIN span.
 * Matches "(India)" / "India" ONLY when "india" is explicitly present in terms.
 */
export function HighlightText({ text, terms = [], span = null }: HighlightTextProps) {
  if (span && span.end > span.start) {
    return (
      <>
        {text.slice(0, span.start)}
        <mark className="mark-hit">{text.slice(span.start, span.end)}</mark>
        {text.slice(span.end)}
      </>
    );
  }

  if (terms.length === 0) {
    return <>{text}</>;
  }

  const termSet = new Set(terms.map((t) => t.toLowerCase()));
  // Split while preserving exact punctuation and whitespace (e.g., "(India)").
  const parts = text.split(/([A-Za-z0-9]+)/);

  return (
    <>
      {parts.map((part, idx) => {
        if (part.length === 0) return null;
        if (termSet.has(part.toLowerCase())) {
          return (
            <mark key={idx} className="mark-hit">
              {part}
            </mark>
          );
        }
        return <span key={idx}>{part}</span>;
      })}
    </>
  );
}
