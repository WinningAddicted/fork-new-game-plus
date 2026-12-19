# Requirements and status

This lists what the build brief asked for and what exists in this repository. "Verified" says how it was checked.

## Competition rules

| Rule | Status |
|---|---|
| Public repository, under 10 MB, exactly one branch | Source is small. Public visibility and branch count are checked at publish time. |
| README with vertical, approach, how it works, assumptions | `README.md` |
| Genuine model calls, no canned AI, no silent fallbacks | Every AI feature calls Gemini through `/api/ai`. Failures are shown with their reason. Demo data is imported, not pre-analysed. |
| Show the real prompt and response | "See the AI call" on every AI feature |

## Product

| Requirement | Status | Verified |
|---|---|---|
| Personal or team workspace, year, title, objectives, context, privacy, consent, no login | Done | Browser walkthrough |
| CSV, TXT, Markdown, JSON, pasted text, demo data (plus ICS calendars) | Done | Unit tests, browser |
| Column detection, mapping preview, malformed-row report, templates, coverage by month | Done | Unit tests, browser |
| Evidence IDs, privacy classes, confidence, review status, originals preserved | Done | Unit tests |
| Deterministic statistics, facts, simulation, endings | Done | Unit tests (slider sensitivity included) |
| Generator and independent Judge, one repair, fail closed, visible badge | Done | Unit tests with scripted models; `npm run test:live` for the real ones |
| Oracle with intent routing, challenge, context, state actions, Undo | Done | Unit tests, browser |
| Reconciliation across intended, recorded and remembered | Done (prompted, validated) | Quality depends on the live model |
| Character sheet with basis labels and Unknown | Done | Unit tests |
| Year map, boss months, memory check | Done | Browser |
| Fork event, respec sliders, alternate branch, labelled simulation | Done | Unit tests, browser |
| Plan, quests, edit, accept, reject, reorder, regenerate | Done | Browser |
| Shareable story, privacy receipt, local leak scan, approval, text and character-card export | Done | Unit tests, browser |
| Delete My Data | Done | Browser |
| Hindi and Hinglish questions and answers | Partial: questions and AI answers only, interface stays English | Retrieval tests; live test |
| PDF, image, screenshot, voice import | Not built | |
| Embeddings, team collaboration, PDF export | Not built | |

## Security and cost

| Requirement | Status |
|---|---|
| Server-only key, same-origin check, body and schema limits, timeouts, token limits | Done |
| Content-free logs | Done |
| Security headers and a strict Content-Security-Policy | Done |
| Per-IP and global limits | Done, but only shared across instances with Upstash or a Vercel Firewall rule. The in-memory fallback is a courtesy limit. |
| Cache by data, privacy and prompt version; cleared when records are excluded | Done |
| No AI call on tab changes | Done |

## Not verified in this repository's history

Live Gemini output quality and latency, the Vercel deployment and the repository settings are verified at handover, not by the unit tests.
