// Runs the Validate node's actual code, pulled straight out of n8n-workflow.json,
// so this test cannot drift from what the workflow ships.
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
  const $ = () => ({ first: () => ({ json: { url: 'https://example.com/jobs/1' } }) });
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
  assert.ok(row.json.logged_at.endsWith('Z'));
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

console.log(`\n${passed} checks passed.`);
