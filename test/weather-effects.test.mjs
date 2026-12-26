import assert from 'node:assert/strict';
import test from 'node:test';
import { DEMOS, mood } from '../docs/js/weather-effects.js';

test('fair weather draws no effect', () => {
  const m = mood({ clouds: 40, code: 2, wind: 10, gust: 14 });
  assert.deepEqual([m.falling, m.storm, m.overcast, m.fog, m.thunder], [0, 0, 0, 0, false]);
  assert.equal(mood({}).overcast, 0);
});

test('bad weather draws what it is', () => {
  const [storm, thunder, blizzard, fog] = ['storm', 'thunder', 'blizzard', 'fog'].map((d) => mood(DEMOS[d]));
  assert.ok(storm.storm === 1 && storm.falling === 1 && !storm.snow && storm.whitecaps === 1);
  assert.ok(thunder.thunder && thunder.overcast === 1);
  assert.ok(blizzard.snow && blizzard.fog > 0.4);
  assert.ok(fog.fog === 1 && fog.falling === 0);
  assert.ok(mood({ clouds: 90, code: 65 }).overcast > mood({ clouds: 90, code: 51 }).overcast);
});
