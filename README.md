# CramKit — Turn course notes into a cram sheet & quiz

Paste your lecture notes, textbook chapter, or revision notes and get a
structured **cram sheet** (key concepts, definitions, formulas, summary),
an interactive **practice quiz**, and **flashcards** — in seconds.

Built for **GenHacks 2026** (AI track) and **MACHINE AGE 2027** by
[altrixot](https://devpost.com/altrixot).

## Try it

Open `index.html` in any browser — no install, no build step, no server.
Or try the live demo: *(link added once deployed — see below)*

Click **“Try sample: Calculus (ε-δ)”** to see it work instantly.

## What it does

- **Cram sheet** — key concepts, definitions, formulas, a 5-sentence
  summary of what matters most, and a “before the exam” checklist.
- **Practice quiz** — 8 questions generated from your notes: multiple
  choice (describe-the-term and name-the-term), fill-in-the-blank, and
  true/false, with instant feedback, explanations, and a live score.
- **Flashcards** — flip through every definition found in your notes.
- **Export** — download the cram sheet + quiz as Markdown, copy it, or print it.
- **Upload** — drop in a `.txt` / `.md` file instead of pasting.

## How it works

**Offline engine (always available, no key, no network).** The app ships a
dependency-free extraction engine (`engine.js`) that runs 100% in the
browser:

- sentence splitting (abbreviation- and decimal-aware)
- keyword / key-phrase extraction (frequency + capitalised phrases)
- definition extraction (`"X is …"`, `"X states that …"`, `"X: …"`, `"X — …"`)
- formula extraction (limits, `f(x) = …`, inequalities, chemical equations, LaTeX `$…$`)
- summary ranking and quiz generation with plausible distractors

**AI enhance (optional).** One click sends your notes to an LLM, which
returns a refined cram sheet and quiz as JSON:

- Default: [Pollinations](https://pollinations.ai) free text API — **no key
  needed** (`https://text.pollinations.ai`). Honest caveat, verified
  Dec 9, 2026: the free tier allows 100 replies/day per IP, and this
  shared sandbox IP had already hit it (HTTP 402). When the free tier is
  busy, the app says so and keeps showing the offline version.
- Or bring your own key for any OpenAI-compatible API (OpenAI, Groq,
  DeepSeek, OpenRouter…). The key is stored only in your browser's
  `localStorage` and is sent only to the endpoint you configure.

If AI enhance fails or times out, the app keeps showing the offline
version and says so — the offline engine is the fallback, not an error.

## Tech

Vanilla HTML / CSS / JavaScript, zero dependencies, zero build step.
`engine.js` is written UMD-style so the same code runs in the browser
and under Node for testing.

## Tests

```bash
node tests/engine.test.js    # extraction + quiz engine (both samples)
node tests/browser.test.js   # full UI flow in headless Chromium + screenshots
```

## Project structure

```
index.html     UI
styles.css     styling
app.js         UI wiring, AI enhance, quiz, export
engine.js      offline extraction + quiz engine (UMD, testable in Node)
samples.js     bundled sample notes (Calculus ε-δ, Photosynthesis)
```

## AI tools used (GenHacks disclosure)

- **Pollinations free text API** — optional AI enhance (no key).
- **Muse (Meta)** — pair-programming the code in this repo; the offline
  engine, samples, tests, and docs were written with it.
- No other AI tools, libraries, or templates were used. All sample
  course notes in `samples.js` are original short study notes written
  for this demo.

## Reuse for MACHINE AGE

The same app is the MACHINE AGE entry: the offline engine + optional AI
enhance is the AI implementation, the live demo link is the working demo,
and this README is the technical documentation. Planned additions for
the 90-day window: more subjects, spaced-repetition scheduling for
flashcards, and a second AI provider.
