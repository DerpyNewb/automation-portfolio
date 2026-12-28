# Job posting intake in n8n

An n8n reference workflow for fetching a job posting, extracting fields with Gemini,
validating the model's output, and appending a row to Google Sheets. Failures route
to a separate sheet tab.

Status: on 28 December 2026 the whole workflow ran in n8n on one real job posting and
wrote its row to a Google Sheet, and a page it couldn't read went to the failures tab.
It isn't in regular use. Local code checks pass. Make and Zapier versions and a measured
platform comparison are planned, not implemented.

## Workflow

```text
Form: job posting URL
  -> freehire lookup
  -> use the returned posting, or fetch the original page on a miss/failure
  -> clean text and cap its length
  -> Gemini structured extraction
  -> validate fields
  -> append to the applications tab

Node errors -> build failure row -> append to the failures tab
```

The extraction schema includes company, role, location, work mode, stated salary,
requirements, a resume-fit score/reason and gaps. Missing salary stays empty. The
fit score is a model judgment, not an objective assessment of hiring suitability.
The `text_source` field records whether the text came from freehire or a scrape.

## Setup

Start a local n8n instance, for example with Docker:

```text
docker run -it --rm -p 5678:5678 -v n8n_data:/home/node/.n8n docker.n8n.io/n8nio/n8n
```

Open `http://localhost:5678`, then:

1. Import `n8n-workflow.json` using **Import from File**.
2. Create Google Sheet tabs named `applications` and `failures`. Copy the header
   rows from `sample-applications.csv` and `sample-failures.csv` into row 1 of the
   matching tab. The Sheets nodes map fields by those names.
3. Add the Gemini API credential to **Google Gemini Chat Model** and Google Sheets
   OAuth credentials to both Sheets nodes. These are separate credentials. See
   [SETUP-GOOGLE.md](SETUP-GOOGLE.md) for the Google sign-in.
4. Replace `PASTE_YOUR_GOOGLE_SHEET_URL_HERE` in both Sheets nodes.
5. Check the resume context in the extraction prompt before using the fit score.
6. Execute the workflow, open its form URL, and submit a posting URL. Verify the
   resulting applications row and deliberately exercise a failure path.

Credentials belong in n8n's credential store, not in the exported workflow. Service
quotas and hosting costs depend on the accounts and environment used; this project
has no measured end-to-end running cost.

## Local checks

```text
node test-validation.mjs
```

The checks load code from `n8n-workflow.json`. They cover valid/invalid extraction
fields, salary omission, tracker headers, text cleanup for scrape/freehire inputs,
and failure-row creation without the `URL` global unavailable in n8n's Code sandbox.
These checks do not call Gemini or write to Google Sheets.

## Recorded runtime evidence

On 23 October 2026, a scratch copy with a manual trigger and no credentialed nodes
exercised the fetch path under `n8n execute`. Cases covered a JobStreet posting
resolved by freehire, a scrape fallback, a page with too little text, a 403 and an
unreachable freehire service. Each took its intended branch. This was a partial
workflow execution, not a successful application-row run.

On 28 December 2026, a copy of this export ran in n8n 2.49.9 with Gemini and Google Sheets
connected. The posting was a real one on python.org, for a junior machine learning engineer:

- Its row appeared in the `applications` tab. The title, salary range, remote status and
  requirements matched the posting, and it scored 4 out of 10. A second run that afternoon
  scored it 7.
- A made-up page that only loads with JavaScript became a row in the `failures` tab.

Earlier that day, a copy ran on four made-up postings, with a Gemini credential attached
and pass-through stand-ins for the two Sheets nodes:

- `gemini-3.5-flash-lite` extracted three postings, and all passed **Validate**. One
  stated a salary, which was copied exactly. The others didn't, and the field stayed empty.
- A senior Kubernetes role the candidate doesn't fit scored 1 out of 10.
- The fourth page only loads with JavaScript. It became a failure row and never reached
  the model.

![Earlier workflow imported into n8n](n8n-canvas-import.png)

The screenshot shows the earlier ten-node workflow before the freehire lookup.
The current export contains thirteen nodes.

## Limits

- Direct scraping may fail on blocked or JavaScript-rendered pages. Text shorter
  than 200 characters is rejected; posting text is capped at 12,000 characters.
- The optional freehire service can miss postings or return closed ones. The
  workflow does not check `closed_at`.
- Extraction and fit judgments still require review. Schema validation cannot
  establish that every extracted statement is supported by the posting.
- The fit score is rough. On 28 December 2026, small changes to the resume text moved one
  posting between 7 and 10, and the real one from 4 to 7. Read the reasoning and gaps
  beside it.
- A failure in the final failure-log write still needs operator attention.
- One real posting has gone all the way to a Google Sheets row. There is no evidence yet of
  sustained operation, measured savings, or a Make/Zapier comparison.

## Next steps

Run it on more real postings and collect dated success/failure
counts, rejected model outputs, source-specific failures and account usage during
real use. Build Make and Zapier versions only when ready to measure them against
the same requirements.

## Repository data

The sample CSVs contain fictional application data. Keep real application records,
credentials and account-specific workflow exports out of version control. Check
exports and screenshots before publishing them.
