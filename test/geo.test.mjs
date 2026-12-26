import assert from 'node:assert/strict';
import test from 'node:test';
import { ago, compassShort, findPort, formatPosition, lightAt, nightPolygon, pointOfSail, subsolar, sunAltitude, sunEvents, voyageStart, windFrom } from '../docs/js/geo.js';
import { placeName, setLang } from '../docs/js/i18n.js';

const t = (iso) => Date.parse(iso) / 1000;

test('sun: solstices, noon and polar night', () => {
  assert.ok(Math.abs(subsolar(t('2027-06-21T12:00:00Z')).lat - 23.44) < 0.05);
  assert.ok(Math.abs(subsolar(t('2027-04-15T12:00:00Z')).lon) < 0.3); // equation of time is about zero
  const longyearbyen = { lat: 78.23, lon: 15.6 };
  assert.equal(lightAt(sunAltitude(t('2026-12-26T11:00:00Z'), longyearbyen)), 'twilight');
  assert.equal(lightAt(sunAltitude(t('2026-12-26T23:00:00Z'), longyearbyen)), 'night');
  assert.equal(lightAt(sunAltitude(t('2027-06-21T23:00:00Z'), longyearbyen)), 'day');
});

test('night polygon: its edge has the sun on the horizon, and its pole is dark', () => {
  const when = t('2026-12-26T12:00:00Z');
  const ring = nightPolygon(when).geometry.coordinates[0];
  for (const [lon, lat] of ring.slice(0, 180)) assert.ok(Math.abs(sunAltitude(when, { lat, lon })) < 0.01);
  assert.ok(ring.some(([, lat]) => lat === 90));
});

test('twilight: every ring follows the sun, in any season, without jumps', () => {
  for (const iso of ['2026-12-26T20:00:00Z', '2027-03-20T12:00:00Z', '2027-06-21T03:00:00Z']) {
    for (const altitude of [0, -6, -18]) {
      const when = t(iso), ring = nightPolygon(when, altitude).geometry.coordinates[0];
      for (const [lon, lat] of ring.slice(0, 361)) assert.ok(Math.abs(sunAltitude(when, { lat, lon }) - altitude) < 0.01);
      assert.deepEqual(ring[0], ring.at(-1));
    }
  }
});

test('sunrise and sunset are read between two samples', () => {
  const [set, rise] = sunEvents([1.2, 0.2, -1.8, -1.8, 0.2], 0);
  assert.deepEqual([set.up, Math.round(set.t)], [false, 900]);
  assert.deepEqual([rise.up, Math.round(rise.t)], [true, 2100]);
});

test('wording in English', () => {
  setLang('en');
  assert.equal(formatPosition({ lat: -20.99999, lon: -54.5 }), '21° 0.0′ S, 54° 30.0′ W');
  assert.equal(compassShort(225), 'SW');
  assert.equal(windFrom(90), 'from the east');
  assert.equal(ago(34 * 3600), '34 h ago');
  assert.equal(placeName('Le Cap'), 'Cape Town');
  assert.equal(placeName('Tromsø'), 'Tromsø');
  setLang('fr');
});

test('wording', () => {
  assert.equal(formatPosition({ lat: -20.99999, lon: 54.5 }), '21° 0,0′ S, 54° 30,0′ E');
  assert.equal(pointOfSail(235, 239), 'de face');
  assert.equal(pointOfSail(59, 239), 'en poupe');
  assert.equal(pointOfSail(329, 239), 'par le travers');
  assert.equal(pointOfSail(5, 355), 'de face');
  assert.equal(ago(34 * 3600), 'il y a 34 h');
  assert.equal(findPort('DURBAN').name, 'Durban');
  assert.equal(findPort(null), null);
});

test('voyage starts at the last stop', () => {
  assert.equal(voyageStart([{ sog: 5 }, { sog: 0 }, { sog: 0.1 }, { sog: 9 }]), 2);
  assert.equal(voyageStart([{ sog: 5 }, { sog: 9 }]), 0);
});
