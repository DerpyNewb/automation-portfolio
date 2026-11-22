// Runs the Validate and Clean HTML nodes' actual code, pulled straight out of
// n8n-workflow.json, so this test cannot drift from what the workflow ships.
//
//   node test-validation.mjs
//
// Why this exists: the Validate node is the only thing standing between a
// hallucinated model response and a row in the tracking sheet. If it silently
// stops rejecting bad output, the sheet fills with plausible garbage and I would
// not notice for weeks.

import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const wf = JSON.parse(readFileSync(new URL('./n8n-workflow.json', import.meta.url), 'utf8'));
const jsCode = wf.nodes.find((n) => n.name === 'Validate')?.parameters?.jsCode;
assert.ok(jsCode, 'no Validate node found in n8n-workflow.json');

// Stand in for the two n8n globals the node uses.
const runValidate = (items) => {
  const $input = { all: () => items.map((json) => ({ json })) };
  const $ = () => ({
    first: () => ({ json: { url: 'https://example.com/jobs/1', text_source: 'scrape' } }),
  });
  return new Function('$input', '$', jsCode)($input, $);
};

const good = {
  company: 'Example Corp',
  role_title: 'Junior Data Analyst',
  location: 'Manila, Philippines',
  remote: 'hybrid',
  salary_range: 'PHP 35,000 - 45,000/month',
  key_requirements: ['SQL', 'Excel', 'Python', 'reporting', 'stakeholder comms'],
  fit_score: 8,
  fit_reasoning: 'Wants SQL and Python for reporting, which is directly evidenced.',
  resume_gaps: ['Power BI'],
};

let passed = 0;
const check = (label, fn) => {
  fn();
  passed++;
  console.log(`  ok  ${label}`);
};
const rejects = (label, patch, expected) =>
  check(label, () =>
    assert.throws(() => runValidate([{ output: { ...good, ...patch } }]), expected));

console.log('Validate node:');

check('accepts a well-formed response', () => {
  const [row] = runValidate([{ output: good }]);
  assert.equal(row.json.company, 'Example Corp');
  assert.equal(row.json.fit_score, 8);
  assert.equal(row.json.status, 'new');
  assert.equal(row.json.url, 'https://example.com/jobs/1');
  assert.equal(row.json.text_source, 'scrape');
  assert.ok(row.json.logged_at.endsWith('Z'));
});

check('emits exactly the applications sheet columns', () => {
  // Sheets auto-maps by header name, so a key the sheet lacks is silently dropped.
  const header = readFileSync(new URL('./sample-applications.csv', import.meta.url), 'utf8')
    .split('\n')[0].trim().split(',');
  const [row] = runValidate([{ output: good }]);
  assert.deepEqual(Object.keys(row.json), header);
});

check('reads output whether or not the parser wraps it', () => {
  const [wrapped] = runValidate([{ output: good }]);
  const [bare] = runValidate([good]);
  assert.equal(wrapped.json.company, bare.json.company);
});

check('keeps an unstated salary empty rather than inventing one', () => {
  const [row] = runValidate([{ output: { ...good, salary_range: null } }]);
  assert.equal(row.json.salary_range, '');
});

check('caps key_requirements at 5', () => {
  const seven = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
  const [row] = runValidate([{ output: { ...good, key_requirements: seven } }]);
  assert.equal(row.json.key_requirements, 'a; b; c; d; e');
});

check('flattens resume_gaps to a string', () => {
  const [row] = runValidate([{ output: { ...good, resume_gaps: ['Spring', 'AWS'] } }]);
  assert.equal(row.json.resume_gaps, 'Spring; AWS');
});

rejects('rejects a missing company', { company: '' }, /missing required field\(s\): company/);
rejects('rejects a missing fit_reasoning', { fit_reasoning: null }, /missing required field\(s\): fit_reasoning/);
rejects('rejects an invented remote value', { remote: 'maybe' }, /remote was "maybe"/);
rejects('rejects an out-of-range fit_score', { fit_score: 42 }, /fit_score was "42"/);
rejects('rejects a non-numeric fit_score', { fit_score: 'very good' }, /fit_score was "very good"/);

check('processes every item in a batch', () => {
  const rows = runValidate([{ output: good }, { output: { ...good, company: 'Second Corp' } }]);
  assert.equal(rows.length, 2);
  assert.equal(rows[1].json.company, 'Second Corp');
});

console.log('\nClean HTML node:');

const cleanCode = wf.nodes.find((n) => n.name === 'Clean HTML')?.parameters?.jsCode;
assert.ok(cleanCode, 'no Clean HTML node found in n8n-workflow.json');

// data is a string from Fetch posting, a job record from Fetch from freehire.
const runClean = (data) => {
  const $input = { first: () => ({ json: { data } }) };
  const $ = () => ({ first: () => ({ json: { 'Job posting URL': 'https://example.com/jobs/1' } }) });
  return new Function('$input', '$', cleanCode)($input, $)[0].json;
};
const body = `<p>${'Builds weekly SQL reports for the operations team. '.repeat(8)}</p>`;

check('strips a scraped page to text', () => {
  const out = runClean(`<html><script>track()</script>${body}</html>`);
  assert.equal(out.text_source, 'scrape');
  assert.ok(!out.pageText.includes('<') && !out.pageText.includes('track()'));
});

check('puts title, company and location in front of a freehire description', () => {
  const out = runClean({
    title: 'Jr. Data Analyst',
    company: 'Example Corp',
    location: 'Quezon City, Metro Manila',
    work_mode: 'onsite',
    description: body,
  });
  assert.equal(out.text_source, 'freehire');
  assert.ok(out.pageText.startsWith(
    'Jr. Data Analyst at Example Corp. Location: Quezon City, Metro Manila. Work mode: onsite. Builds'));
});

check('rejects a near-empty page instead of sending it to the model', () => {
  assert.throws(() => runClean('<html><div id="root"></div></html>'), /Only \d+ chars/);
});

console.log('\nBuild failure row node:');

const failCode = wf.nodes.find((n) => n.name === 'Build failure row')?.parameters?.jsCode;
assert.ok(failCode, 'no Build failure row node found in n8n-workflow.json');

// URL is passed as undefined because n8n's Code node sandbox has no URL global.
const runFail = (errorJson, from, url) => {
  const $input = { first: () => ({ json: errorJson }) };
  const $ = () => ({ first: () => ({ json: { 'Job posting URL': url } }) });
  return new Function('$input', '$', '$prevNode', 'URL', failCode)(
    $input, $, { name: from }, undefined)[0].json;
};

check('names the failing node and the posting host from a Code node error', () => {
  const row = runFail({ error: 'Only 171 chars of text' }, 'Clean HTML', 'https://www.Example.com/jobs/1?x=1');
  assert.equal(row.failed_node, 'Clean HTML');
  assert.equal(row.source, 'example.com');
  assert.equal(row.message, 'Only 171 chars of text');
});

check('does the same for an HTTP node error object', () => {
  const row = runFail({ error: { name: 'AxiosError', message: '403 - ""' } }, 'Fetch posting',
    'https://ph.jobstreet.com/job/95427074');
  assert.equal(row.failed_node, 'Fetch posting');
  assert.equal(row.source, 'ph.jobstreet.com');
  assert.equal(row.message, '403 - ""');
});

check('flags a URL it cannot read instead of throwing', () => {
  assert.equal(runFail({ error: 'x' }, 'Fetch posting', 'not a url').source, 'unparseable-url');
});

console.log(`\n${passed} checks passed.`);
