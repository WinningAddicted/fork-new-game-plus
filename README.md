# FORK: NEW GAME+

**Challenge vertical: Year-in-Review Analyst.**
Turn a person's or team's real records into an honest, evidence-backed review of the year, test other choices, and leave with a realistic plan for the next one.

> Your year was a story. Now discover the choices that shape the next one.

## What it does

You import journals, calendars, expense and activity CSVs, project logs, retrospectives or pasted notes. The app builds three views of the same year and looks for where they disagree:

| Mirror | Built from |
|---|---|
| Intended | goals, resolutions, stated priorities |
| Recorded | calendar, projects, activity, expenses |
| Remembered | journal, retrospectives, your corrections |

It plays as a short, click-through game in five stages. A one-time introduction explains it, and everything you choose is a click:

1. **The Guess.** Before the records are shown, you answer a few questions about your own year (which month was busiest, where the hours went). Then the records answer, and the app scores you.
2. **The Trail.** You walk the year month by month. At each stop you see that month's real records and choose what you would have done differently, or stay the course. The result of each choice appears next to it: that month's hours, and the year so far, simulated against recorded. Choices change only the month they are made in. Labelled *SIMULATED, NOT A PREDICTION*. The trail ends with an ending compared against the one you actually lived.
3. **The Reckoning.** The AI finds the most meaningful things in the year, including where intention, records and memory disagree. You answer each finding ("this rings true" or "the records missed something"), turn it into a quest, or keep it out of your story.
4. **New Game+.** A character sheet where every stat says whether it is observed, self-reported or unknown, and a plan for next year (priorities, habits, risks, milestones, early-warning signs, a 30-day start). Each item says whether it rests on records, a goal or an assumption.
5. **The Chronicle.** A shareable story written only from records you marked Shareable, checked by a local scan before you can copy it. When you finish, "Play again" clears the year and starts a new one.

Beside every stage sits the **Oracle**, where you can ask anything in English, Hindi or Hinglish, challenge a conclusion, add missing context, or change the app's state ("reduce meeting load by 30%", "seal my Wealth stat").

## How it works

Code owns everything that must be right. The AI interprets, discovers and explains.

```
records ─ ingest ─▶ evidence (E1, E2…) + privacy label
                         │
  question ─▶ 1 permission filter ─▶ 2 retrieval (TF-IDF, month/type filters) + calculated facts (S-…)
                         │
                   3 Gemini Generator  → structured JSON, claims tagged observation / interpretation / unknown
                         │
                   4 code validation   → schema, citation IDs exist, every number traceable, privacy, size
                         │
                   5 Gemini Judge      → separate model, 8 checks, PASS / REPAIR / ABSTAIN
                         │
                   6 one repair at most (specific criticism → regenerate → revalidate → rejudge)
                         │
                   7 deliver with citations and Judge badge, or withhold with the reason
```

- A response that fails code validation never reaches the Judge, and the Judge cannot waive a code failure.
- The Judge only ever sees records the person has authorised. Excluded records are not sendable at all: the request schema has no legal value for them. Story requests accept Shareable evidence only.
- The Judge fails closed. A malformed verdict, a timeout, a quota error or an unavailable provider all withhold the answer and say why. Nothing is substituted.
- The Judge is practical, not pedantic. It blocks an answer for invented evidence, a number that appears nowhere in the data, a citation that does not exist, or a privacy leak. Matters of style, tone, length or a missing caveat are reported as advice and never block. A claim worded as a cause is relabelled "interpretation" by code instead of being rejected.
- A PASS that contradicts the Judge's own findings on those blocking checks is downgraded to REPAIR.
- If Gemini is briefly overloaded (HTTP 500, 502, 503 or 504) the server waits and resends up to twice before giving up and saying so.
- Code lowers (never raises) the model's stated confidence to fit how much independent evidence it cites.
- Deterministic answers (totals, peak months) are computed by code and labelled "No AI was used".
- "See the AI call" shows the real instructions, input and response for each Generator and Judge call. Responses that failed verification are hidden from that view.

### Where GenAI is used (all Google Gemini, server side)

| Feature | Model role | Judged |
|---|---|---|
| The Reckoning: insights and intent-versus-record reconciliation | Generator | Yes |
| Oracle answers to questions, and proposed state changes | Generator | Yes |
| Challenge and revision of an insight | Generator | Yes |
| Next-year plan | Generator | Yes |
| Chronicle (shareable story) | Generator | Yes, with Shareable evidence only |
| Review of each of the above | Judge | n/a |

Not AI, by design: parsing, dates, totals, retrieval, privacy permissions, citation checks, simulation maths, endings, quests state, export filtering.

### Privacy and data

- No login and no database. Records live in this browser's IndexedDB, with no server-side copy, and are lost if site data is cleared.
- Before the first AI request the app explains what is sent, to whom, and asks for consent. "Delete my data" clears local data. It cannot delete anything Google has received.
- Privacy states per record: **Shareable**, **Private analysis only** (never in a story), **Excluded** (never sent). Months, stats and insights can also be sealed out of the story.
- Story pipeline: shareable records only, contact details masked, generated, validated, judged on shareable evidence, then a **local scan** compares the text with every withheld record for copied phrases, names and amounts. Sharing stays blocked until the scan is clean and you approve. The scan can miss a paraphrase, so the app says so.
- Uploaded text is untrusted data. It is escaped inside a delimited data block and the prompts say it is never an instruction.
- The API key is read only on the server. Requests must come from the site's own origin, are size-limited, schema-validated and rate-limited. Logs hold task names, status, timings and token counts, never content.

## Run it

```bash
npm install
cp .env.example .env.local     # then add GEMINI_API_KEY
npm run check:models           # confirms the key and both model IDs with a real call each
npm run dev
```

| Variable | Purpose |
|---|---|
| `GEMINI_API_KEY` | Server only. Never prefix with `NEXT_PUBLIC_`. |
| `GEMINI_GENERATOR_MODEL` | Default `gemini-3-flash-preview` |
| `GEMINI_JUDGE_MODEL` | Default `gemini-3.5-flash-lite` |
| `GEMINI_JUDGE_TIMEOUT_MS` | Default 8000. The Judge fails closed on timeout. |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Optional Upstash Redis for shared rate limits |

Without a key the app still runs. Import, coverage, statistics, the guess game, the trail, character sheet, quests and direct commands all work. AI buttons are disabled with an explanation.

### Tests

```bash
npm test                # 110 unit and integration tests, no network
npm run typecheck && npm run lint && npm run build
npm run test:live       # real Gemini Generator and Judge on the demo data; needs GEMINI_API_KEY
```

`test:live` prints per-task verdicts, latencies and token counts. A withheld result is a valid outcome and is reported, not hidden.

### Deploying

Import the repository into Vercel, set `GEMINI_API_KEY` in Project Settings, deploy. Process-local rate limits do not hold across serverless instances. For a public deployment, add a shared store (Upstash via the Vercel Marketplace sets the `KV_*` variables) or a Vercel Firewall rate-limit rule on `/api/ai`. `/api/status` reports whether a shared limiter is active.

## Assumptions and limits

- A calendar entry is not completed work, activity is not productivity, spending is not wealth, meetings are not relationships, and a missing record is not inactivity. The prompts, validators and character sheet are built around that. Health, wealth, relationships and energy stay **Unknown** unless you rate them yourself.
- Hours come from the `duration` column or calendar start and end times. Work you never recorded is missing from every total.
- A "boss month" needs your own words about difficulty, not only a busy calendar. The simulation's "heavy month" means 1.25 times your typical month. Both rules are shown in the app.
- The trail applies each choice to its own month only and moves a share of freed hours into focused work. It models arithmetic, not people.
- Ambiguous dates (03/04/2026), impossible dates, unreadable numbers and out-of-year records are held back and shown for review. Rows that cannot be parsed are listed, never dropped silently.
- Demo data is synthetic, labelled **DEMO DATA**, and goes through the same import path as uploaded files. Insights, answers and plans are always generated by the model from whatever is loaded.
- Judge approval is quality control by a second model, not proof of truth.
- Not built: PDF, image and voice import, embeddings, team collaboration, PDF export, a translated interface. Hindi and Hinglish work for questions and AI answers; buttons stay in English.

## Layout

```
src/lib/ingest     parsing, dates, classification, demo loader
src/lib/analytics  monthly statistics, facts, character sheet, simulation
src/lib/privacy    permissions, story filter, local leak scan
src/lib/retrieval  TF-IDF search, Hindi/Hinglish bridge, calculated answers, commands
src/lib/ai         contract (zod), prompts, validators, pipeline, Gemini transport
src/lib/server     config and rate limiting
src/lib/client     workspace reducer, IndexedDB, request builders
src/app/api        /api/ai (judged pipeline, streamed stages), /api/status
src/components     the staged game: intro, guess, trail, reckoning, new game+, chronicle
tests              Vitest suites; tests/live runs against real Gemini
```
