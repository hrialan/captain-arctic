import assert from 'node:assert/strict';
import test from 'node:test';
import { page, stamp } from '../scripts/stamp.mjs';

test('the page points to the current files (otherwise run "npm run stamp")', () => {
  assert.equal(page(), stamp(page()));
});
