import test from 'node:test';
import assert from 'node:assert/strict';
import { collectionStatus } from '../docs/js/status.js';

const NOW = 1_800_000_000, H = 3600;
const status = (change) => {
  const { level, reason } = collectionStatus({ checked: NOW - H, weatherAt: NOW - H, sources: { barentswatch: 'ok', openwaters: 'ok' }, ...change }, NOW);
  return `${level} ${reason}`;
};

test('status of the collection', () => {
  assert.equal(status({}), 'ok fine');
  assert.equal(status({ weatherAt: undefined }), 'ok fine', 'the weather is still loading');
  assert.equal(status({ sources: { barentswatch: 'not configured', openwaters: 'ok' } }), 'ok fine');
  assert.equal(status({ sources: { barentswatch: 'ok', openwaters: 'error' } }), 'warn source');
  assert.equal(status({ sources: { barentswatch: 'not configured', openwaters: 'error' } }), 'bad sources');
  assert.equal(status({ sources: { barentswatch: 'error', openwaters: 'error' } }), 'bad sources');
  assert.equal(status({ checked: NOW - 9 * H }), 'warn late');
  assert.equal(status({ checked: NOW - 25 * H }), 'bad stopped');
  assert.equal(status({ weatherAt: null }), 'warn weather');
  assert.equal(status({ checked: undefined }), 'bad unreachable');
});
