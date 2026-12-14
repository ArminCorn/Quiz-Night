// Tests for the country tool (colors, continents, outlines).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { flagColors, sortByLightness } from '../scripts/lib/colors.js';
import { lookupCountry, mapContinent } from '../scripts/lib/countries.js';
import { corePolygons, findCountry, outlineSvg } from '../scripts/lib/geo.js';
import { formatJson } from '../scripts/country.js';

const require = createRequire(import.meta.url);
const flag = (iso) => readFileSync(require.resolve(`svg-country-flags/svg/${iso}.svg`), 'utf8');
const hexes = (r) => r.main.map((c) => c.hex).sort();

test('Flag colors: exact values, no edge blends, details below the threshold', async () => {
  assert.deepEqual(hexes(await flagColors(flag('de'))), ['#000000', '#DD0000', '#FFCE00']);
  assert.deepEqual(hexes(await flagColors(flag('se'))), ['#006AA7', '#FECC00']);
  const us = await flagColors(flag('us'));
  assert.deepEqual(hexes(us), ['#3C3B6E', '#B22234', '#FFFFFF']);
  assert.equal(us.minor.length, 0, 'edges between stripes are not a color of their own');
  const es = await flagColors(flag('es'));
  assert.deepEqual(hexes(es), ['#C60B1E', '#FFC400'], 'coat of arms is ignored');
  assert.ok(es.minor.length > 0, 'coat of arms colors are listed for checking');
  const br = await flagColors(flag('br'), { minShare: 0.008 });
  assert.ok(hexes(br).includes('#FFFFFF'), 'with a lower threshold the white is included');
});

test('Neutral order by lightness', () => {
  assert.deepEqual(sortByLightness(['#FFFFFF', '#000000', '#DD0000']), ['#000000', '#DD0000', '#FFFFFF']);
});

test('Country lookup: English name, continent, borderline cases', () => {
  assert.equal(lookupCountry('de').name, 'Germany');
  assert.equal(lookupCountry('DE').continent, 'Europe');
  assert.equal(lookupCountry('BR').continent, 'South America');
  assert.ok(lookupCountry('RU').otherContinents.includes('Europe'), 'Russia detected as borderline case');
  assert.equal(lookupCountry('XX'), null);
  assert.equal(lookupCountry('DEU'), null);
  assert.equal(mapContinent('643'), 'Asia', 'Russia is entirely Asia on the map');
});

test('Core territory: overseas territories are dropped, nearby islands stay', () => {
  const fr = findCountry(lookupCountry('FR').numeric);
  const core = corePolygons(fr, 300);
  assert.ok(core.dropped >= 5, 'French overseas territories left out');
  // Corsica (≈ 42° N, 9° E) stays
  assert.ok(core.kept.some((p) => p[0].some(([lon, lat]) => lon > 8.5 && lon < 9.6 && lat > 41.3 && lat < 43)));
  // French Guiana (≈ 4° N) is gone
  assert.ok(!core.kept.some((p) => p[0].some(([, lat]) => lat < 10)));
  const us = corePolygons(findCountry(lookupCountry('US').numeric), 300);
  assert.ok(!us.kept.some((p) => p[0].some(([lon]) => lon < -130)), 'Alaska and Hawaii left out');
});

test('Outline SVG: standalone, no color in the code, handy size', () => {
  const se = findCountry(lookupCountry('SE').numeric);
  const svg = outlineSvg(corePolygons(se).kept);
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 \d+ \d+"><path fill="currentColor"/);
  assert.ok(svg.length < 60_000, `too big: ${svg.length}`);
});

test('JSON output: lists on one line', () => {
  assert.equal(formatJson({ a: [1, 2], b: ['#FFF', '#000'] }), '{\n  "a": [1, 2],\n  "b": ["#FFF", "#000"]\n}\n');
});
