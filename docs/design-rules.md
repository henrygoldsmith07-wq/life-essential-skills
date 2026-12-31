# Design rules

The learner dashboard, Discover page and landing page follow the ten unslop
rules from @gkurttech's "How to unslop your UI, part 1" (Henry, 24 Dec 2026):

1. No coloured left borders or accent bars on cards, rows, callouts or alerts.
2. Delete extra text: no decorative eyebrows, subtitles that repeat a heading or
   helper sentences that repeat a label.
3. Never nest modals. The app uses inline expansion and `<details>`, not dialogs.
4. Write plain copy: short, concrete words; no marketing voice or exclamation
   marks.
5. Critique the screen, then delete more.
6. Badges only for exceptions. Normal states are plain text.
7. No layout shift: reserve space for async content and match skeleton sizes to
   the real content.
8. Make the full row clickable: a list row is one target, not a small button on
   the right.
9. Study real apps for spacing, type scale, table density and empty states.
10. Use one skeleton: one shimmer, one shape language, one reduced-motion rule.

## Audit — 24 Dec 2026

Before:

- Coloured left borders on `.feature`, `.feedback`, `.capcard`, `.situation`,
  `.simcard`, `.sim__trap`, `.notice--info`, Discover `.card`, `.caveat` and
  `.notice`; coloured top bars on `.pick` and `.quiz-panel`.
- Decorative uppercase eyebrows on every learner section, card and feedback
  block, the Discover hero and the landing page.
- Status chips (`.cap`) on every roadmap capability row, pathway/locality pills
  on Today, and a bordered `.kind` pill on every paper row.
- Practice task rows and paper rows were only clickable through a small button
  or title link.
- Discover picks appeared after the feed loaded, shifting the toolbar down;
  `.skeleton-text` did not share the card skeleton's shimmer.

After:

- All coloured left borders and accent bars removed; neutral borders, spacing
  and plain backgrounds carry hierarchy. `scripts/verify_styles.js` fails if a
  `border-left` returns to a stylesheet.
- Eyebrows removed; state labels that carry meaning (simulation eligibility,
  part progress, AI-assisted draft) are plain sentence-case text.
  `scripts/verify_styles.js` fails if `class="eyebrow"` returns.
- Roadmap capability status is plain text; Today pathway/locality is a muted
  meta line; paper kind is plain text. Exception badges remain: `Return check`,
  `Essential`, `Preprint`.
- Practice rows are full-row links (`<a class="row row--task" data-task>`);
  paper rows use a stretched title link so the whole row is clickable while
  alphaXiv stays a separate link.
- Discover renders pick skeletons before the feed arrives and uses one shimmer
  for cards, picks and stat text, with a single reduced-motion rule.
- No nested modals exist; copy has no marketing words or exclamation marks.

## Design pass — 29 Dec 2026 (reference pack + winning mechanics)

Applied Henry's 29 Dec direction: one strong visual anchor per screen, one accent
colour per screen, real materials and soft shadows, big numerals, one idea per
screen, the nine dark-mode rules, and the winning mechanics from the 10-app list.

- **Dark theme** (nine dark-mode rules): tinted near-black page `#0f1513`, cards a
  shade lighter `#161f1c`, dimmed nav, softened green/red/amber, text at ~90% white,
  a thin lit top edge on cards, magenta-free state surfaces re-tinted for dark.
- **Consistency ring** (Streaks): Today opens with a ring for consecutive active days,
  the run capped at seven for the ring's fill; the count is the big numeral.
- **Year in dots** (Life Dots): Progress shows 52 × 7 dots, one per day, lit only on
  days that hold a stored attempt, review or observation — nothing invented.
- **Budget jar** (Marble): the budget tool draws a jar that fills to the share of
  income still unallocated.
- **Onboarding question** (Bevel's first rule): "What is holding you back?" appears
  before the goal questions and each answer names the part of the product it maps to.
- One accent colour per screen (the green), soft shadows via the lit top edge, and
  numerals set larger and tabular for the metrics, ring count and day totals.

## Design pass 2 - 31 Dec 2026 (Roadmap, simulation, landing)

Second pass at the screens the 29 Dec pass did not touch, same rules: one anchor
per screen, big numerals, one accent, the nine dark-mode rules.

- **Milestones anchor** (Roadmap): the Milestones panel now opens with the earned
  count as a 2.2rem tabular numeral (`earned of total`) plus a slim fill bar, so the
  screen reads as progress instead of a paragraph.
- **Stage numeral** (Simulation): the current part is set as a 1.6rem tabular numeral
  inside the unchanged `Part 1 of 3` line.
- **Landing dark theme**: the landing page previously borrowed the browser default
  black. It now declares its own dark surface: tinted near-black page `#0f1513`, text
  at ~90% white, a note card a shade lighter `#161f1c` with a thin lit top edge, a
  dimmed header rule and the softened accent `#6fd3b8` (with `#06231c` text on fills).
- **Discover audit**: `research/research.css` already carried its dark variable set
  (tinted `#0f1513` page, `#161f1c` cards, dimmed toolbar, softened accent) from
  the 29 Dec pass, so no further change was needed there.

- **Guard script** (Henry 31 Dec software-factory rule): `scripts/verify_miss_classes.js`
  now checks the recurring miss classes automatically in CI - AA contrast for every
  text/background token pair in light and dark, every light token re-tinted in the
  dark block, a dark block in every stylesheet that styles app surfaces, and the
  landing page owning a tinted dark page with a lighter note card and AA accent.
