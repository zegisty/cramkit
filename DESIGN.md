# CramKit — Redesign DESIGN.md

**Date:** 2026-12-09 · **Mode:** Operate (a tool; brand lives in precise details) + Persuade first screen
**Stack:** vanilla HTML/CSS/JS, zero dependencies, no build step, fully offline (self-hosted fonts).

## Concept card (awwwards Phase 1)

- **Idea:** The night-before desk. Messy notes go in; one lit exam page comes out.
- **Metaphor:** a desk lamp over a paper page at 2 a.m. — dark room, lit page.
- **Signature:** the highlighter line. When a sheet generates, a yellow line climbs the
  results section and the paper sheet is revealed underneath (taste-skill moment
  `line-carries-colour`, dealt). The same yellow is the only accent everywhere: primary
  button, selection, focus ring, the line.
- **Emotion:** calm, focused, 2 a.m. clarity.
- **Motion verb:** the sweep. The line climbs; everything else steps and presses quietly.
- **Screenshot frame:** the dark first screen — huge "Turn notes into a cram sheet" over the
  lit workbench window; or the yellow line mid-climb over the paper sheet.
- **Genericness test:** remove the logo and it is still CramKit — no other study tool is a
  dark desk with one lit page and a highlighter line.

## Direction (awwwards-web-design, one line)

**Editorial catalogue (+ object hero layer) for CramKit: the night-before desk — messy notes
typeset into one lit exam page. Ground #0d0c0a, ink #f2efe4, accent #f2d500. Display
Instrument Sans 500 at 72px (1440) / 40px (390). Clock expo-out
cubic-bezier(.22,1,.36,1), ladder 90/120/150/240/520ms.**

Three concepts were scored (awwwards Phase 1); the desk won on fit + feasibility:
1. The night-before desk (chosen) — material: the desk lamp + paper page; verb: sweep.
2. The exam paper — red-pen annotations; rejected: red is a second accent, and red-pen
   marking reads as grading, not studying.
3. The highlighter — yellow as the whole brand; folded into the chosen concept as the
   signature instead of the whole direction.

The old look (cream ground + serif + red rule + highlighter) is NOT defended: it sits on
the "cream + serif + terracotta" AI tell and the user called it ugly. The new direction
keeps the paper as an *object* (the sheet, lit on a dark desk) instead of as the page
ground, and drops the serif display and the red rule entirely.

## Taste-skill deal (plan line 2)

Kind **software** · hero **centred** (x.ai-style: pill, centred h1 72px/2 lines max 36 chars,
lead 20/30, two pill buttons, lit frame with the workbench window rising out of it, fading
over its last 18%) · palette **brand** (ground #0d0c0a, ink #f2efe4, accent highlighter
#f2d500 — CramKit's own accent, via `start.mjs brand`; the first dealt palette,
plaster-rose, was rejected on the record: warm off-white + deep rose is the current look
the brief says to leave behind; the second, blue-black-cornflower, supplied the dark-ground
structure) · type **instrument** (Instrument Sans + DM Mono, self-hosted woff2 in
`fonts/`, no CDN) · nav **nav-centre** · footer **footer-columns** · close **close-type** ·
rhythm **space** (one ground; the results section is the single ground change the dealt
moment needs) · buttons **pill** · mark **stack** · moment **line-carries-colour** on the
results section (section on the paper ground, inset stage in the dark ground, 1px accent
line climbs foot to top).

## Sections (one per screen where the page is a page; the tool's workbench is content)

1. **Nav** (`header.nav`, nav-centre): stack mark + CramKit left, words centre
   (Paste notes → #input, Results → #results, Shortcuts → #shortcuts), main action
   "Generate cram sheet" right.
2. **Hero** (centred, exactly one screen): pill "Offline engine · No account, no key",
   h1 "Turn notes into a cram sheet", lead (one hard fact: 8-question quiz), buttons
   "Generate cram sheet" + "Try a sample", then the workbench window in the lit frame.
3. **Workbench** (inside the hero frame, continues below the fold): input panel (textarea,
   word count, generate, AI enhance, samples, upload, clear, AI settings) + output panel
   (empty state with a real sample sheet, then results).
4. **Results** (`section#results`, paper ground, `data-moment="line-carries-colour"`):
   chapters 01 Key concepts, 02 Definitions, 03 Formulas, 04 Summary, 05 Exam checklist;
   sliding pill tabs (Sheet / Quiz / Cards); export bar (Download .md, Copy, Print,
   version switches); quiz with instant feedback + score; flashcards (click/Enter/Space
   to flip, arrow keys to move).
5. **Close** (footer row 1, close-type): h2 "Your next cram sheet", line, button
   "Generate cram sheet".
6. **Footer** (footer-columns): CramKit line, On this page, Shortcuts (real keyboard
   shortcuts), legal row. Phone bar: "Generate cram sheet" (appears once the hero's
   button has scrolled away).

## System

- **Tokens** (`:root` only, hallmark floor): `--p-bg #0d0c0a`, `--p-surface #171512`,
  `--p-ink #f2efe4`, `--p-muted #a39d8d`, `--p-line #2e2a22`, `--p-accent #f2d500`,
  `--p-action #f2d500`, `--p-action-ink #0d0c0a`; inverse (paper):
  `--p-inv-bg #f2efe4`, `--p-inv-surface #dfddd2`, `--p-inv-ink #0d0c0a`,
  `--p-inv-muted #595752`, `--p-inv-line #d5cfbd`; status `--good #2f7d4f`,
  `--good-bg #dcead9`, `--bad #a83c22`, `--bad-bg #f3ddd2` (measured on paper ground).
  Kit aliases (`--bg`, `--ink`, `--action`, `--accent`, …) point at these for
  `assets/motion/motion.css` and the moment CSS.
- **Type:** Instrument Sans 500 display (tracking −0.028em, −0.036em at hero size,
  stretch 96%), text 400/500; DM Mono 400/500 for data only (counts, scores, chapter
  numbers, `03 / 08`). Scale: h1 72/40, h2 48/30, h3 28/24, lead 20/18, body 16/26,
  small 14, labels 13/500 sentence case. `text-wrap: balance` on display heads.
- **Motion** (taste-skill layer, `assets/motion/`): hero entrance once on load (h1 lines
  rise 700ms, 80ms apart; lead/buttons fade up 12px, 520ms, 60ms apart; window settles
  .98→1, 900ms); buttons step 1px up on hover, press sinks 1px + scale .985; tabs get a
  sliding ink pill indicator (240ms); links draw their underline; focus ring 2px accent,
  2px off; flashcard flip 450ms on click (a product swap, not a hover effect); quiz
  feedback instant; toast 400ms. No scroll reveals except the dealt moment. Reduced
  motion: everything rests, hero stands, moment still.
- **States:** hover, focus-visible, active, disabled (three channels: fill, ink, cursor),
  loading (enhancing), error (AI fail toast names the problem + recovery), empty
  (designed empty state with a real sample sheet).

## Copy (taste-skill copy.md)

- h1 names the category: "Turn notes into a cram sheet". First screen hard fact: the
  8-question quiz, offline, no account, no key. Buttons verb + object. No slop words,
  no invented metrics, no captions under visuals, no eyebrow above any heading.

## Skills run and what each changed

- **awwwards-web-design** — direction picker (editorial catalogue + object hero, task-first
  tie-break), signature invention (desk lamp + paper + highlighter sweep, scored 3 concepts),
  hard rules (content visible by default, one direction, palette discipline, 390px first
  screen designed). Its recipes/tokens.css naming informed the token block.
- **awwwards (juliobsz)** — concept card, genericness test, quality bar (aim 8+ per
  category), QA loop shape (screenshots read at full size, two passes).
- **top-design** — 10/10 rubric + seven pillars; drove the type-as-architecture call
  (display ≥10× body in the hero: 72px vs 16px is 4.5× — recorded as a shortfall vs its
  10:1 ask; the centred hero's 72px cap is the dealt hero's measured size, kept for the
  one-screen fit), custom easing mandate, the diagnostic checklist.
- **design-taste-frontend** — the deal above (hero, palette structure, type pairing, nav/
  footer/close/rhythm/buttons/mark, moment), the motion layer (`assets/motion/` copied in
  and loaded), the moment module (`assets/moments/` copied in, `line-carries-colour`
  mounted on #results, re-mounted after generate/tab switch so its block list includes
  the generated sheet), copy rules, and the finish gate (`gate.mjs`, run at the end).
- **hallmark** — `redesign` full depth; `sloplint` before-record (12 FAIL, 12 REFLEX,
  1 WARN on the old build); floor rules applied (tokens at :root only, no transition:all,
  no eyebrow, no tracked-caps labels, no middle-dot meta, no card-in-card, no emoji,
  Hallmark stamp as CSS line 1). After-sweep recorded in the report.
- **impeccable** — `new-work` replacement world (not polish on the old look) + `craft-floor`
  read before editing: contrast, depth, spacing, type, one authored moment, states,
  browser surfaces (selection, caret, scrollbar, focus), copy. Its bans removed the red
  margin rule (bar down one side of a box), the grain overlay, and the system-face
  display (resolved by self-hosted Instrument Sans). Binary NOT executed, per the brief.
- **emil-design-eng** — animation decision framework (frequency table: tab switches and
  card flips are frequent → fast; the generate reveal is rare → expressive), custom
  easings, press scale, transitions-not-keyframes for interactive state, reduced-motion
  handling. Before/After table in the report.
- **motion-design (LottieFiles)** — personality: Premium (350–600ms, cubic-bezier
  (.4,0,.2,1), 0% overshoot) for the reveal; Corporate durations for UI (120–250ms);
  three motion layers (primary: the line; secondary: button steps; ambient: none — the
  desk is still at rest by design, recorded); 1/3 stagger budget (hero lines 80ms apart,
  total ≤240ms).
- **better-typography** — scale with semantic names, line-height by role, tracking by
  size, 65–75ch measure, tabular-nums on counts/scores, 16px inputs on mobile,
  `text-wrap: balance` on heads, smart punctuation.
- **better-colors** — ramps→roles, one accent, semantic tokens, measured pairs (recorded
  below in Verification).
- **better-ui** — radius math (outer = inner + padding), hover gated on
  `(hover: hover)`, icon stroke matched to text weight, shadows for elevation only.
- **better-motion** — exact durations (press 90–150ms, tabs 240ms, reveal 520–900ms),
  exits shorter than enters, transitions not keyframes for state, reduced-motion gate.
  Note: its press scale 0.96 differs from taste-skill's .985 — taste-skill governs
  (user-picked skill, explicit motion layer).
- **better-layout** — group with space (2× gaps between groups), shared edges (1280 wrap,
  24px gutters), `minmax(0,1fr)`, `min-width: 0` on text children, one primary action
  per view, content bleeds/controls float.
- **better-accessibility** — skip link first, landmarks, tabs as `tablist` with
  `aria-selected` + arrow keys, flashcard as a real button (Enter/Space flip, arrow-key
  nav), `role="status"` toast, `aria-live` score, 24px minimum targets (44px primary),
  focus never hidden, 200% zoom / 320px reflow.
- **jury** — self-score from screenshots against the quality-bar rubric (no subagent
  available at depth 2; marked as self-score, not blind). Scorecard in the report.
- **web-design-guidelines** — Vercel command.md checklist applied at the final audit;
  findings in the report.

## Conflicts resolved (on the record)

1. **Taste-skill hover moves the box (button +1px, card +2px) vs awwwards-web-design
   hard rule 8 ("hover never moves the box").** Taste-skill governs: it is the
   user-picked skill and its motion layer is explicit ("never strip or override it").
2. **Hallmark floor 9 (no tracked-caps labels) vs awwwards P4 (tracked-caps corner
   chrome).** Hallmark governs: small labels are sentence case, body face, untracked;
   mono is data only.
3. **Impeccable bans section numbers 01/02/03 unless the sequence carries information.**
   The sheet's chapters ARE a sequence (read 01→05), so numbered chapters stay.
4. **Taste-skill rhythm "space" (one ground) vs the dealt moment needing a ground
   change.** The results section is the single ground change (dark → paper); the rest of
   the page holds one ground.
5. **Top-design wants display ≥10× body; the dealt centred hero caps h1 at 72px.**
   The hero's measured 72px wins (one-screen fit); the sheet title and footer wordmark
   carry the larger type moments instead.

6. **Hero window: no fade mask on the workbench.** The dealt centred hero wants the
   lit frame to show its top 335px and fade over the last 18%. A working tool must
   not hide its controls under a mask, so the window is shown whole (soft shadow
   instead of a fade). Cost, measured: the hero is 1.12 screens at 1440x900
   (1.16 at 390x844) instead of exactly one; the AI-enhance settings disclosure
   sits ~108px below the fold. Accepted: every primary control is above the fold.

## Verification (build record, 2026-12-09)

- `node tests/engine.test.js` — ALL TESTS PASSED (before and after; re-run after every edit).
- Screenshots (real Chrome 159, read at full size): `shots/01-hero-1440.png`,
  `02-hero-390.png`, `03-generated-1440.png` (sheet, chapters 01–05, toast),
  `04-quiz-1440.png` (answered, correct green / wrong red, score live),
  `05-cards-1440.png` (flipped card, Previous/Next visible after the paper-button fix),
  `06-moment-mid-1440.png` (dark cover over the paper, line climbing),
  `07-generated-390.png` (mobile sheet + actionbar), `08-reduced-1440.png`
  (hero stands complete under reduced motion). Zero console errors in every run.
- Contrast, computed (not estimated): ink/bg 16.98:1, muted/bg 7.23:1,
  ink/accent 13.31:1, ink/paper 16.98:1, muted/paper 8.70:1 (after darkening
  `--p-inv-muted` #595752 → #45423c to clear the taste 7:1 body bar),
  muted/inv-surface 7.35:1, good/paper 5.61:1, bad/paper 5.47:1.
- `copy-lint.mjs` — 0 FAIL, 1 WARN (the `1 / 2 / 3` shortcut keys read as a stat
  strip; false positive, they are literal keyboard keys).
- Hallmark `sloplint.mjs` — 0 FAIL in the app's own files (12 → 0 after fixing print
  colour literals, the em dash in the title/legal line, the 13-word lead, and all
  4px-scale spacing). 4 FAIL remain, all inside the taste-skill's shipped
  `assets/motion/motion.css` (colour literals in dead-code shadows, two hidden-at-rest
  rules including the entrance hide the kit documents with a 700ms safety mark):
  kit-owned, not edited. 5 WARN remain (2 kit hover rules, 2 deliberate
  input-panel choices, 1 nav-shape note). Render tier not run (no puppeteer-core).
- Taste-skill `moments.mjs check` — 1 moment, line-carries-colour, ok.
- Taste-skill `perf.mjs` — 0 FAIL, 0 WARN → PASS (FCP/LCP 368 ms CPU-relative,
  CLS 0.000, blocking 14 ms, CSS 46.1 KiB, fonts 70.8 KiB, 0 broken requests).
- Taste-skill `consistency.mjs` (5 widths) — first run 99 FAIL / 53 WARN
  instances; after fixes (unified primary button size, verb-first labels,
  scroll-spy nav, darker muted, section-gap symmetry, tap targets, share metas,
  footer structure) second run 76 FAIL / 38 WARN. Every remaining FAIL is a
  marketing-page rhythm rule (section-height, one-section, one-heading,
  hero-screen/fold/maxchars, neighbour), a centred-text container rule, kit-owned
  moment geometry, or a mid-fade contrast sample (settled state measured above).
- Taste-skill `gate.mjs` — **GATE: FAIL 14 (round 2 of 3)**. All 5 waivers accepted
  (`.taste-skill/waivers.json`): section-height #results, hero-screen #top,
  text-contrast h2.big, no-visual #top, copy-actions #sampleCalc. The 14 open
  FAILs are the same judged-false families listed above; PASS is not reachable
  under the 5-waiver cap because the gate's rules are marketing-page rules and
  CramKit is a tool. No kit-edited or checker-gaming findings; hero-enter and
  moment-none (the two WARNs held as FAILs) both pass.
- `assets/layout/check.mjs` — no horizontal overflow at 1440x900 or 390x844;
  findings are the same rhythm family (screen-short/height, neighbour,
  hero-fold/maxchars on #results and #top).
- Vercel `command.md` audit — applied; fixed: checklist checkboxes wrapped in
  `<label>` with curly quotes, `autocomplete="off"` + `spellcheck="false"` on the
  BYOK fields, font preloads, `color-scheme: dark` on `:root` with `color-scheme:
  light` on the paper section (fixed dark-rendered checkboxes),
  `touch-action: manipulation` on buttons, tap-highlight token, `.tabs` wraps at
  320px. Accepted deviations: tab state is not in the URL (hashes are the section
  anchors); Clear has no confirmation (notes restore from localStorage on reload).
- Jury self-score (no subagent available at depth 2; self-score, NOT blind):
  Design 7, Usability 7, Creativity 7, Content 7 → **weighted 7.0**
  (Honorable Mention starts at 6.5; recent Site of the Day winners average 7.2–7.6).
  Developer: Semantics/SEO 7, Animations/Transitions 7, Accessibility 7, WPO 7,
  Responsive 8, Markup/Meta-data 7. Axe and scroll-fps were NOT run (playwright
  npm module not installed; jury `audit.mjs`/`shoot.mjs` need it) — the scores
  are capped by that, not by what the screenshots show.
- Environment note: this VM runs as root, so the taste-skill scripts' Chrome
  would not start without `--no-sandbox`. The skill files were NOT edited;
  `CHROME_PATH=/tmp/chrome-nosandbox.sh` (a wrapper adding `--no-sandbox`) was
  used for every browser check. The wrapper is ephemeral (`/tmp`); a future run
  needs it again or a root-safe Chrome.

## Verification

- `node tests/engine.test.js` — must pass before and after.
- Screenshots (real browser, read at full size): 1440 hero, generated sheet mid-moment,
  quiz answered, flashcards, 390 empty + generated, reduced-motion.
- `node scripts/copy-lint.mjs index.html --kind software` — 0 FAIL.
- `node scripts/gate.mjs index.html` — GATE: PASS (or waivers listed).
- `node <hallmark>/scripts/sloplint.mjs index.html --genre modern-minimal` — 0 FAIL
  (render tier unavailable: no puppeteer-core; noted).
- Contrast pairs measured (recorded in the final report, not estimated).
