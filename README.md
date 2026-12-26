# FileSure Company Search

A fast, static company search page over the 600 synthetic Indian company records in `companies.csv`. Built for the FileSure AI Builder Internship take-home with a calm, ledger-style interface designed for CAs, lawyers, and business owners.

**Live link**: https://aakshat-01.github.io/filesure-company-search/

## What it does

- **Finds companies despite typos, suffix variations, and old names** — handles missing, extra, substituted, and swapped letters, treats `Pvt Ltd` and `Private Limited` as equivalent, treats `India` / `(India)` as optional, searches former names (`old_name`), and looks up full or partial company numbers (CINs).
- **Explains every match** — each result card displays why it matched (exact name, similar spelling with the correction, matched old name, company number match, or partial match) and highlights the matched words where they matched (`formerly ...` when the old name matched, current name when the current name matched, and `(India)` only when you typed `india`).
- **Disambiguates near-twins at a glance** — 83% of the dataset shares a core name with at least one other record. Single-column white cards show state, status pill (text + dot, never colour alone), incorporation date (`23 Oct 1997`), paid-up capital (`₹4.29 Cr` / `₹49 L`), and monospace CIN without requiring a click.
- **Opens full details cleanly** — clicking a card (or pressing `Enter`) opens a right-side slide-over drawer on desktop (full-screen sheet on phone) with all 7 CSV fields, exact Indian-grouped rupee capital (`₹4,29,00,000`), and a `Copy number` button with a manual-select fallback if clipboard access fails.
- **Filters, sorting, keyboard nav, and shareable links** — multi-select state (10) and status (4) filters with **disjunctive** live counts, 6 sort orders, progressive batches of 30 (`Show more`), `/` to focus search, `ArrowUp`/`ArrowDown` to step through cards, `Enter` to open, `Esc` to close, URL query-param sync, and `aria-live` result announcements.
- **Deliberate states** — welcoming empty state with clickable examples and `Browse all 600 companies`, broad-query guidance (`Private Limited`, `India`), labelled partial-match fallback, `matches hidden by filters` notice, plain zero-results state with one best `Did you mean` suggestion (never on unmatched numeric/CIN queries), and a 100-character input cap with no horizontal overflow on phones (`360px+`).

## How the search works

All CSV parsing, normalization, matching, ranking, formatting, and URL-state logic lives in one dependency-free file: [`src/search.ts`](src/search.ts). No black-box search library is used.

1. **Normalization**
   - Lowercases text, strips punctuation (including parentheses around `(India)`), and collapses spaces.
   - Normalizes legal suffixes (`Private Limited`, `Pvt Ltd`, `Pvt. Ltd.`, `Private Ltd`, `Limited`, `Ltd`) so suffix differences never block a match.
   - Tracks whether the user actually typed `india`: omitting it still finds `... India ...` companies, and `(India)` is only highlighted when `india` was typed.
2. **Company number (CIN) detection**
   - If the trimmed query contains any digit, search switches to CIN-only mode (case-insensitive, spaces ignored): exact (`1000`) → prefix (`650`) → substring (`550`).
   - If a numeric/CIN query matches nothing, it returns zero results with **no** fuzzy name `Did you mean` suggestion.
3. **Generic-word noise gate**
   - Queries made only of `private`, `limited`, `pvt`, `ltd`, or `india` return a `too-broad` guidance state instead of dumping hundreds of unrelated records.
4. **Per-word scoring**
   - Each meaningful query word is paired greedily with its best unused word in `name` or `old_name`:
     - Exact word: `100`
     - Prefix (min 3 chars): `85`
     - **Damerau-Levenshtein typo tolerance** (insertion, deletion, substitution, and adjacent letter swap all count as 1 edit): `1` edit = `75` (allowed for length 4+), `2` edits = `62` (allowed for length 6+)
     - Substring (min 4 chars): `55`
   - **Why I dropped the phonetic skeleton**: I initially added a small Indian-English phonetic skeleton fallback (`ph → f`, `ck → k`, dropped inner vowels). Even after tightening it (min length 5, skeleton distance ≤ 1, score below a 1-edit typo), testing common English words caught false positives: `corner`, `turner`, and `burner` all matched `Girnar` (`crnr`/`trnr`/`brnr` vs `grnr`). I dropped it completely because Damerau-Levenshtein alone already catches realistic misspellings like `Zephyrs Electricals`, `Zefyrus Electricals` (2 edits), `Indryani Textiles`, `Sahaydria Foods`, `Quilon Steels`, and `Vasundra` with zero false positives.
5. **Strict all-words first, labelled partial fallback second**
   - A company must match **every** meaningful query word (on `name` or `old_name`) to enter strict results.
   - If strict matching finds matches *before* filters, fallback never runs — if active filters hide them all, you get a `matches hidden by filters` notice instead.
   - Only when strict matching returns `0` **before** filters (and the query has 2+ meaningful words) does fallback run. Fallback requires at least one matched **distinctive** word (not generic and not one of the 12 common sector words), so `Manthan Exports` falls back cleanly with a banner and per-card label while `Zxyqwerty Chemicals` returns `0` results instead of dumping 65 Chemicals companies.
6. **Collision priority & deterministic tie-break**
   - Current-name matches (`700–915`) always rank ahead of colliding former-name matches (`400–480`), e.g. searching `Harbourly Electricals` lists current `Harbourly Electricals` companies first and `Manthan Logistics Private Limited` (`formerly Harbourly Electricals Private Limited`) below them.
   - Deterministic tie-break order: **score** (highest first) → **Active** before other statuses → **name A–Z** → **oldest incorporation date** → **company number A–Z**.
7. **Static data loading**
   - `companies.csv` stays in the repo root and is bundled synchronously at build time via Vite's `?raw` import in [`src/data.ts`](src/data.ts) (~12 KB gzipped). Zero runtime `fetch`, zero CORS issues, and safe under the GitHub Pages sub-path `/filesure-company-search/`.

## Stack

- React 19 + Vite 6 + TypeScript (strict, erasable syntax)
- Plain custom CSS in [`src/index.css`](src/index.css) (no Tailwind CSS, no icon/motion/search/CSV libraries)
- Google Fonts (`IBM Plex Sans` + `IBM Plex Mono`) with system-font fallbacks
- Inline SVGs only
- Node's built-in `node:test` runner for unit tests (zero extra devDependencies)

## Project structure

```text
├── .github/workflows/deploy.yml   # GitHub Pages build + deploy on push to main
├── companies.csv                  # 600 synthetic company records (source of truth)
├── index.html                     # Title, meta, IBM Plex fonts, inline SVG favicon
├── vite.config.ts                 # base: '/filesure-company-search/'
└── src/
    ├── search.ts                  # Pure CSV parser, search engine, formatters, URL helpers
    ├── search.test.ts             # 21 real-row unit tests via node:test
    ├── data.ts                    # Vite ?raw CSV import + precomputed index
    ├── index.css                  # Custom CSS tokens, ledger layout, subtle reduced-motion CSS
    ├── App.tsx                    # State, 140ms debounce, URL sync, keyboard nav, ARIA live
    └── components/
        ├── CompanyCard.tsx        # Single-column ledger card with aligned 4-fact strip
        ├── DetailDrawer.tsx       # Slide-over drawer (desktop) / full-screen sheet (phone)
        ├── Filters.tsx            # Disjunctive multi-select state & status filters
        ├── EmptyState.tsx         # Welcoming start state, examples, browse-all button
        └── HighlightText.tsx      # Safe <mark> highlighter for name, old name, and CIN
```

## Run locally & test

Requires Node 24+ (built-in TypeScript execution for `node:test`).

```bash
npm install
npm test       # runs node --test src/search.test.ts (21 real-row tests)
npm run dev    # starts Vite dev server at /filesure-company-search/
npm run build  # type-checks (tsc --noEmit) and builds static dist/
```

## What I would build next

- **Scale past 600 records**: move to a pre-built inverted/trigram index in a Web Worker (or server-side search API with pagination) to handle 2M+ real MCA company and LLP records smoothly.
- **More fields from official MCA master data**: directors/DIN lookup, registered office city/PIN filter, industry NIC code, and filing/charge timelines.
- **Multi-word phrase recovery & better `Did you mean`**: handle merged/split words (e.g. `ManthanLogistics`) and add a small keyboard focus-trap inside the detail drawer and mobile filter sheet.
- **URL-linked detail drawer**: optionally sync the opened CIN (`?company=...`) so teammates can share a direct link to one specific company record.
- **End-to-end visual tests**: add automated viewport regression checks across `360px`, `768px`, and `1280px` including contrast and keyboard tab-order assertions.
