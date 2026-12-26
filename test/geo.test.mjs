import assert from 'node:assert/strict';
import test from 'node:test';
import { ago, compassShort, findPort, formatPosition, lightAt, nightPolygon, nightShade, pointOfSail, subsolar, sunAltitude, sunEvents, voyageStart, windFrom } from '../docs/js/geo.js';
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
  for (const [lon, lat] of ring.slice(0, 181)) assert.ok(Math.abs(sunAltitude(when, { lat, lon })) < 0.01);
  assert.ok(ring.some(([, lat]) => lat === 90));
});

test('twilight: every ring follows the sun, in any season, without jumps', () => {
  for (const iso of ['2026-12-26T20:00:00Z', '2027-03-20T12:00:00Z', '2027-06-21T03:00:00Z']) {
    for (const altitude of [0, -6, -18]) {
      const when = t(iso), ring = nightPolygon(when, altitude).geometry.coordinates[0];
      for (const [lon, lat] of ring.slice(0, 181)) assert.ok(Math.abs(sunAltitude(when, { lat, lon }) - altitude) < 0.01);
      assert.deepEqual(ring[0], ring.at(-1));
    }
  }
});

test('twilight bands: each place is in one band only, the right one', () => {
  const inside = (ring, x, y) => ring.reduce((odd, [x1, y1], i) => {
    const [x2, y2] = ring[(i + 1) % ring.length];
    return (y1 > y) !== (y2 > y) && x < x1 + ((y - y1) / (y2 - y1)) * (x2 - x1) ? !odd : odd;
  }, false);
  for (const iso of ['2026-12-26T16:30:00Z', '2027-03-20T12:00:00Z', '2027-03-28T05:00:00Z', '2027-06-21T03:00:00Z']) {
    const { features } = nightShade(t(iso));
    for (let lat = -84; lat <= 84; lat += 7) for (let lon = -179; lon < 180; lon += 13) {
      const altitude = sunAltitude(t(iso), { lat, lon });
      if (altitude > -18.2 && Math.abs((altitude * 2) - Math.round(altitude * 2)) < 0.1) continue; // on a border
      const found = features.filter(({ geometry: { coordinates } }) => [-720, -360, 0, 360, 720].some((s) => coordinates.reduce((odd, ring) => odd !== inside(ring, lon + s, lat), false)));
      assert.equal(found.length, altitude < 0 ? 1 : 0, `${iso} ${lat} ${lon} ${altitude}`);
      if (found.length) assert.ok(Math.abs(found[0].properties.k - Math.min(1, -altitude / 18)) < 0.03);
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
