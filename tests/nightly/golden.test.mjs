// A made-up Orca folder built into a story and compared with a saved one.
// After a change that is meant to alter it: UPDATE_GOLDEN=1 node --test tests/nightly/golden.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { collect } from '../../skills/orca-wrapped/scripts/collect/index.mjs';
import '../../skills/orca-wrapped/assets/slides.js';
import { makeOrcaDir } from '../helpers/fixture.mjs';
import { fullOrca } from '../helpers/full-orca.mjs';

const summary = collect(makeOrcaDir(fullOrca()), { timeZone: 'Asia/Singapore', now: Date.UTC(2026, 5, 30) });
const { build, view } = globalThis.OrcaSlides;

function matches(name, actual) {
  const file = new URL(`golden/${name}`, import.meta.url);
  if (process.env.UPDATE_GOLDEN) fs.writeFileSync(file, actual);
  assert.equal(actual, fs.readFileSync(file, 'utf8'));
}

test('the summary is the saved one', () => {
  matches('expected-summary.json', `${JSON.stringify(summary, null, 2)}\n`);
});

test('the slides are the saved ones', () => {
  matches('slides.html', `${build(summary).map(view).join('\n')}\n`);
});
