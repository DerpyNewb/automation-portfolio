# Automation Portfolio — n8n vs. Make vs. Zapier

One workflow, built three times, measured against itself.

**The workflow:** paste a job posting URL → the automation fetches the page, uses an
LLM to pull out structured fields (company, role, location, salary, remote/onsite,
key requirements), scores it against my resume, and appends a row to a tracking
sheet.

**Why this one:** I was already doing it by hand. This is a real thing I maintain,
not a toy webhook that posts "hello" to Slack.

**Why three times:** the interesting output isn't the workflow, it's the comparison.
Same requirements, three platforms, and an honest account of what each one cost in
build time, run cost, and things it simply couldn't do.

**Status:** Phase 1 built — `n8n-workflow.json` is complete and its validation logic
passes 11 checks. It has never been imported into a running n8n or run against a live
posting; both are Phase 2.

## Build phases

1. ~~**Build the n8n version.**~~ Done — see Phase 1 below.
2. **Run it live for 6–8 weeks** against my real job search, keeping a failure log.
   This is the phase a weekend project can't fake.
3. **Port to Make and Zapier.** Half a day each once the spec is settled, and the
   comparison table gets measured numbers instead of guesses.
4. **Write up the comparison.** That writeup is the actual portfolio artifact.

---

## The comparison (Phase 4 — fill in after all three are built)

| | n8n | Make | Zapier |
|---|---|---|---|
| Build time (hours) | | | |
| Steps / modules / tasks per run | | | |
| Cost at 100 runs/month | | | |
| Cost at 1,000 runs/month | | | |
| Could it do the full spec? | | | |
| What it couldn't do | | | |
| What broke during the build | | | |

Write the findings as prose underneath — trade-offs, not a winner. Cheapest is not
the same as best, and self-hosted has an operating cost that doesn't show up on an
invoice.

---

## Phase 1 — n8n (self-hosted), the reference build

The only one of the three that can do the whole spec without workarounds. Build it
first and treat it as the baseline the other two get measured against.

```
Form trigger (paste URL)
      │
HTTP Request  ── fetch the posting page
      │
HTML / Code   ── strip to plain text, cap length before it hits the model
      │
AI node       ── Gemini: extract structured JSON + fit score vs. my resume
      │
Code          ── validate the JSON has the fields we expect; fail loudly if not
      │
Google Sheets ── append row
      │
(optional) Gmail / Discord ── daily digest of anything scoring above a threshold
```

**The extraction step.** One model call, structured output, these fields:

- `company`, `role_title`, `location`, `remote` (remote/hybrid/onsite/unclear)
- `salary_range` (null if not stated — do not let the model guess)
- `key_requirements` (array, max 5)
- `fit_score` 1–10 against my resume, plus `fit_reasoning` in one sentence
- `resume_gaps` — requirements I don't currently evidence

Put the resume in the system prompt. Ask for JSON, and validate it in the next node
rather than trusting the model to always comply — that validation step is a large
part of what this project demonstrates.

**Setup.** Self-host via Docker (free, no per-run fees, and running it yourself is
half the point):

```
docker run -it --rm -p 5678:5678 -v n8n_data:/home/node/.n8n docker.n8n.io/n8nio/n8n
```

Then open `http://localhost:5678` and:

1. **Import the workflow** — ☰ → Import from File → `n8n-workflow.json`.
2. **Create the Google Sheet.** Two tabs, named exactly `applications` and
   `failures`. Paste the header rows from `sample-applications.csv` and
   `sample-failures.csv` into row 1 of each — the Sheets nodes auto-map by column
   name, so the headers have to match the node output keys exactly (there is a check
   for this in `test-validation.mjs`).
3. **Add credentials** — Google AI (API key from AI Studio, free tier) on the
   *Google Gemini Chat Model* node, Google Sheets OAuth2 on both Sheets nodes —
   walkthrough in `SETUP-GOOGLE.md`, including the publishing-status step that stops
   the token expiring weekly. Note these are two separate Google credentials: the
   Gemini key is not the Sheets OAuth client.
   Credentials live in n8n's own store, never in the exported JSON.
4. **Point the Sheets nodes at the sheet** — replace
   `PASTE_YOUR_GOOGLE_SHEET_URL_HERE` in both.
5. **Run it.** Execute the workflow, open the form URL n8n prints, paste a job
   posting URL.

If a node imports with a version warning, delete it and re-add it from the node
panel — typeVersions here are pinned conservatively, so a newer n8n reads them fine,
but an older one may not.

Cost: n8n free self-hosted, Google Sheets free, and Gemini Flash on Google AI
Studio's free tier — so the running cost of this pipeline is zero, bounded by the
free tier's rate limits rather than by spend. The extraction step is deliberately
model-agnostic: everything downstream of it (the structured output parser, the
*Validate* node, the failure routing) checks the model's output rather than trusting
it, so swapping the model node is a one-node change. Claude Haiku 4.5 is the paid
alternative at roughly half a US cent per posting if free-tier limits become the
binding constraint — measure before switching.

**Local check.**

```
node test-validation.mjs
```

Pulls the *Validate* node's code straight out of `n8n-workflow.json` and runs it
against known-good and known-bad model responses, so the test can't drift from what
the workflow actually ships. It asserts the guard rejects a missing company, an
invented `remote` value, an out-of-range `fit_score`, and — the one that matters —
that a posting with no stated salary comes out empty rather than estimated.

**What it demonstrates:** self-hosting and operating a service rather than clicking
through a SaaS UI; LLM structured extraction *with validation on the output* — the
thing that separates a working pipeline from a demo that breaks on the first weird
input; error routing that produces a usable failure record instead of a red node;
prompt design against a genuinely messy input distribution.

**Expected ceilings** (replace with the real ones after building):

- Raw HTML scraping breaks on JS-rendered postings (LinkedIn, most ATS pages). The
  *Clean HTML* node throws below 200 characters of extracted text specifically so
  this lands in the failure log instead of reaching the model. Note which sites fail
  rather than pretending it's universal.
- `fit_score` is one model's opinion, not a measurement. Don't present it as one.
- The 12k character cap on posting text is a guess. If long postings are getting
  truncated mid-requirements, raise it — and note that cost scales with it.

**Import verified.** The workflow imports into n8n 2.37.7 and every node resolves —
all ten load with their real types, no version warnings, no unrecognised nodes. The
only three nodes flagged are *Google Gemini Chat Model*, *Append to tracker* and *Log
failure*, each for the same reason: credentials aren't attached yet.

![The imported workflow on the n8n canvas](n8n-canvas-import.png)

Two things the import taught us, both now fixed in the committed JSON:

- **The CLI importer requires a top-level `id`.** Without one,
  `n8n import:workflow` fails with `SQLITE_CONSTRAINT: NOT NULL constraint failed:
  workflow_entity.id`. The UI's *Import from File* generates an id for you, so a
  hand-authored workflow can import fine one way and fail the other.
- **The model string was wrong.** The Gemini node's own default is
  `models/gemini-2.5-flash`; the workflow had been written against `2.0`. The
  parameter *names* (`modelName`, `options.temperature`, `options.maxOutputTokens`)
  were all correct.

**Deliverables:** `n8n-workflow.json` ✅ · `test-validation.mjs` ✅ · `SETUP-GOOGLE.md` ✅ ·
`sample-applications.csv` / `sample-failures.csv` ✅ · `n8n-canvas-import.png` ✅ ·
build notes ✅ · a screenshot of a *successful run* — still outstanding, and it needs
credentials plus a live posting

---

## Phase 2 — run it live (the part that matters)

Building the workflow is a weekend. *Operating* it is the thing nobody else in the
applicant pool will have.

Run the n8n version against my real job search for **6–8 weeks** before touching Make
or Zapier. It costs nothing extra — I'm applying to jobs anyway — and it turns "I
built an automation" into "I operated one, and here's what broke."

**Start the failure log on day one.** Reconstructing it later is worthless; the value
is in dated entries written while the fix was still annoying.

| Date | Posting source | What failed | Root cause | Fix |
|---|---|---|---|---|
| | | | | |

Track alongside it:

- Postings processed / succeeded / failed
- Failure rate by source — which job boards are hostile to scraping
- Model output rejected by the validation node, and why
- Cost to date (zero on the Gemini free tier — but log rate-limit rejections, which
  are the free tier's real cost, and what a paid key would have cost at this volume)
- Uptime, including the stretches where the container was down and I didn't notice

**Failures to expect** — log them properly rather than quietly fixing and forgetting:
JS-rendered postings returning empty HTML, rate limits and IP blocks, the model
returning prose instead of JSON, a salary hallucinated where none was stated, a
posting in a format the prompt never anticipated, Google Sheets auth expiring.

**Deliverables:** the `failures` sheet tab (see `sample-failures.csv` for its shape) ·
run statistics · cost to date

**Why it's worth 6 weeks of patience:** "412 postings processed, 31 failed, here's
the breakdown and what I changed" is a sentence with evidence behind it. "I built a
job tracker" is not. Same reason the six-year modding project reads stronger than
anything I could ship this month.

---

## Phase 3a — Make port

Same spec, rebuilt on Make's free tier. The point isn't proving Make can do it — it's
recording what changed and what it cost.

- Same scenario shape: webhook/form → HTTP → text cleanup → Gemini → Sheets
- Use Make's native AI module for whichever provider the n8n build settled on, rather
  than a raw HTTP call, so the comparison reflects normal platform usage — and note
  if the provider you picked has no native module, because that gap is itself a
  finding for the comparison table
- No free-form code node on the free tier the way n8n has — use the built-in
  text/parse modules and note where that got awkward
- Free tier caps operations per month; count how many operations *one run* costs,
  because that number is the whole cost story

**Measure while building, not from memory afterwards:** build time to first
successful run · operations per run · anything from the spec you had to drop, fake,
or work around · where the visual canvas was genuinely better than n8n's, if it was

**Deliverables:** `make-blueprint.sanitized.json` · `make-screenshot.png` · notes

---

## Phase 3b — Zapier port

Same spec, Zapier free tier. Expected to be the most constrained, and that finding is
the deliverable — as long as it's reported fairly rather than as a dunk.

- Free tier limits multi-step Zaps and meters tasks per month; the full pipeline may
  not fit. If it doesn't, build the largest honest subset and say exactly where it
  stopped.
- Code steps and some AI actions sit behind paid plans. Note what's gated, don't work
  around it silently — a paywalled step is a real cost of the platform.
- Zaps are linear. If the spec needs a branch (e.g. skip low-fit postings), record
  what that costs versus a branch node in n8n or Make.

**Measure while building:** build time · tasks per run, and cost at 100 and 1,000
runs/month · which steps were impossible, gated, or awkward · where Zapier was
actually the fastest of the three — it likely will be for the simple parts, and the
writeup is worth less if it only lists the losses

**Deliverables:** `zapier-steps.md` (no clean export format) · `zapier-screenshot.png`
· notes

---

## Ground rules for this repo

- **No real application data committed.** The tracker runs against my actual job
  search; anything published here uses a sanitized sample sheet with fake companies.
- **No credentials, ever.** Workflow exports from all three platforms can embed
  webhook URLs, account IDs, and occasionally tokens. Scrub every export before it
  goes in — see `.gitignore`, and check the diff anyway.
- **Screenshots over promises.** Each build ends with the exported workflow, a
  screenshot of it running, and a short "what I learned" note.
