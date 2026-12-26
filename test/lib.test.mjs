import assert from 'node:assert/strict';
import test from 'node:test';
import { despike, distanceNm, latestFix, makeFix, mergeTrack, pack, parseBarentsWatch, parseOpenWaters, unpack } from '../collector/lib.mjs';

const T = 1800000000;
const at = (min, lat, lon = 15, src = 'bw') => ({ t: T + min * 60, lat, lon, sog: 8, cog: 0, src });

test('unusable AIS positions are refused', () => {
  assert.equal(makeFix('2027-01-01T00:00:00Z', 91, 181, 1, 1, 'bw'), null);
  assert.equal(makeFix('2027-01-01T00:00:00Z', 0, 0, 1, 1, 'bw'), null);
  assert.equal(makeFix('nope', 70, 15, 1, 1, 'bw'), null);
  const f = makeFix('2027-01-01T00:00:00Z', 70, 15, 102.3, 360, 'bw');
  assert.deepEqual([f.sog, f.cog], [null, null]);
});

test('both sources parse to the same shape', () => {
  const bw = parseBarentsWatch([{ msgtime: '2027-01-01T00:00:00+00:00', latitude: 70, longitude: 15, speedOverGround: 8, courseOverGround: 12.4 }]);
  const ow = parseOpenWaters({ geometry: { type: 'LineString', coordinates: [[15, 70]] }, properties: { times: ['2027-01-01T00:00:00Z'], sog: [8], cog: [12.4] } });
  assert.deepEqual({ ...bw[0], src: 0 }, { ...ow[0], src: 0 });
  assert.deepEqual(parseOpenWaters({ geometry: null }), []);
  assert.deepEqual(unpack(pack(bw[0])), bw[0]);
});

test('distance: one degree of latitude is 60 nm', () => {
  assert.ok(Math.abs(distanceNm(at(0, 70), at(0, 71)) - 60) < 0.1);
});

test('an isolated jump is dropped', () => {
  const out = despike([at(0, 70), at(10, 40), at(20, 70.04)]);
  assert.deepEqual(out.map((f) => f.lat), [70, 70.04]);
});

test('merge thins, keeps stored points and accepts late positions', () => {
  const stored = [at(0, 70), at(60, 70.13)];
  const out = mergeTrack(stored, [at(5, 70.01), at(30, 70.06), at(90, 70.2), at(60, 70.13, 15, 'ow')]);
  assert.deepEqual(out.map((f) => f.lat), [70, 70.06, 70.13, 70.2]);
  assert.deepEqual(mergeTrack(out, [at(30, 70.06)]), out);
});

test('a moored ship adds few points, but its last fix stays fresh', () => {
  const fixes = Array.from({ length: 144 }, (_, i) => at(i * 10, 70)); // 24 h
  const track = mergeTrack([], fixes);
  assert.ok(track.length <= 5, `${track.length} points`);
  assert.equal(latestFix(track, fixes, null).t, fixes.at(-1).t);
});

test('a corrupt last position is ignored', () => {
  const track = mergeTrack([at(0, 70)], [at(20, 10)]);
  assert.equal(track.length, 1);
  assert.equal(latestFix(track, [at(20, 10)], null).lat, 70);
});
