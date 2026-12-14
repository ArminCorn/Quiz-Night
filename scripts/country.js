// Creates or updates a country for Countrivia.
//
//   npm run country -- DE              create Germany
//   npm run country -- BR --min 0.8    take colors from 0.8 % of the area (default 2 %)
//   npm run country -- NO --km 700     wider core territory (default 300 km)
//
// Creates: flag SVG, outline SVG (core territory and full) and the entry in
// formats/countrivia/content.json with name, continent and flag colors.
// Only the hint stays a placeholder "[HINT]".
//
// For a country that already exists, flag, outline and colors are generated
// again; name, continent, hint and the switches stay as they are.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { flagColors, sortByLightness } from './lib/colors.js';
import { lookupCountry } from './lib/countries.js';
import { corePolygons, findCountry, outlineSvg } from './lib/geo.js';

const require = createRequire(import.meta.url);
const FORMAT_DIR = fileURLToPath(new URL('../formats/countrivia/', import.meta.url));
const ASSETS = `${FORMAT_DIR}assets/`;
const CONTENT = `${FORMAT_DIR}content.json`;
export const PLACEHOLDER_NAME = '[COUNTRY]';
export const PLACEHOLDER_HINT = '[HINT]';

function parseArgs(argv) {
  const args = { iso: null, min: 2, km: 300 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--min') args.min = Number(argv[++i]);
    else if (a === '--km') args.km = Number(argv[++i]);
    else if (!a.startsWith('--')) args.iso = a;
  }
  return args;
}

function fail(message) {
  console.error(`\n  Error: ${message}\n`);
  process.exit(1);
}

/**
 * Make the internal ids of a flag unique (e.g. id="a" → id="pa-a"). Several
 * flags on one page (content check) would otherwise share ids, and a flag would
 * use another flag's star or shape.
 */
function prefixIds(svg, prefix) {
  const ids = [...svg.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  let out = svg;
  for (const id of new Set(ids)) {
    const esc = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out
      .replace(new RegExp(`(\\sid=")${esc}"`, 'g'), `$1${prefix}-${id}"`)
      .replace(new RegExp(`((?:xlink:)?href=")#${esc}"`, 'g'), `$1#${prefix}-${id}"`)
      .replace(new RegExp(`url\\(#${esc}\\)`, 'g'), `url(#${prefix}-${id})`);
  }
  return out;
}

/** Clean a flag SVG: no scripts, no event handlers, no external references. */
function sanitizeSvg(svg) {
  return svg
    .replace(/<\?xml[^>]*>\s*/g, '')
    .replace(/<!DOCTYPE[^>]*>\s*/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*')/gi, '')
    .replace(/\s(xlink:)?href\s*=\s*("(?!#)[^"]*"|'(?!#)[^']*')/gi, '')
    .trim();
}

/** JSON with number/text lists on one line (easier to read when editing). */
export function formatJson(value) {
  return `${JSON.stringify(value, null, 2).replace(/\[\s+((?:"[^"\n]*"|-?\d+(?:\.\d+)?)(?:,\s+(?:"[^"\n]*"|-?\d+(?:\.\d+)?))*)\s+\]/g, (m, inner) => `[${inner.replace(/,\s+/g, ', ')}]`)}\n`;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.iso) fail('Please give an ISO code, e.g.  npm run country -- DE');
  const country = lookupCountry(args.iso);
  if (!country) fail(`"${args.iso}" is not a valid ISO 3166 code (two letters, e.g. DE, FR, JP).`);
  const iso = country.iso;
  const lower = iso.toLowerCase();

  // ---- Flag
  let flagSource;
  try {
    flagSource = require.resolve(`svg-country-flags/svg/${lower}.svg`);
  } catch {
    fail(`No flag for ${iso} found in the package svg-country-flags.`);
  }
  const flag = prefixIds(sanitizeSvg(readFileSync(flagSource, 'utf8')), lower);
  writeFileSync(`${ASSETS}flags/${lower}.svg`, `${flag}\n`);

  // ---- Colors
  const { main: mainColors, minor } = await flagColors(flag, { minShare: args.min / 100 });
  const colors = sortByLightness(mainColors.map((c) => c.hex));

  // ---- Outline
  const geo = findCountry(country.numeric);
  if (!geo) fail(`No outline for ${iso} found in Natural Earth.`);
  const core = corePolygons(geo, args.km);
  const allPolys = geo.geometry.type === 'Polygon' ? [geo.geometry.coordinates] : geo.geometry.coordinates;
  const coreSvg = outlineSvg(core.kept);
  const fullSvg = outlineSvg(allPolys);
  writeFileSync(`${ASSETS}outlines/${lower}.svg`, coreSvg);
  writeFileSync(`${ASSETS}outlines/${lower}-full.svg`, fullSvg);

  // ---- Entry
  const content = JSON.parse(readFileSync(CONTENT, 'utf8'));
  content.countries ??= [];
  const generated = { colors, outline: `outlines/${lower}.svg`, flag: `flags/${lower}.svg` };
  let entry = content.countries.find((l) => String(l.iso ?? '').toUpperCase() === iso);
  let action;
  if (entry) {
    const oldColors = JSON.stringify(entry.colors ?? []);
    Object.assign(entry, generated);
    action = 'updated';
    if (oldColors !== JSON.stringify(colors)) console.log(`  Note: colors read again (before: ${oldColors}).`);
  } else {
    entry = {
      iso,
      name: country.name,
      continent: country.continent ?? 'Europe',
      ...generated,
      hint: PLACEHOLDER_HINT,
      coreTerritoryOnly: true,
      example: false,
    };
    const slot = content.countries.findIndex((l) => l.name === PLACEHOLDER_NAME);
    if (slot >= 0) content.countries[slot] = entry;
    else content.countries.push(entry);
    action = slot >= 0 ? 'created (replaces a placeholder)' : 'created (appended at the end)';
  }
  writeFileSync(CONTENT, formatJson(content));

  // ---- Output
  const kb = (s) => `${Math.round(Buffer.byteLength(s) / 1024)} KB`;
  console.log('');
  console.log(`  ${entry.name} (${iso}) ${action}`);
  console.log('');
  console.log(`  Continent:   ${entry.continent}${country.otherContinents.length ? `   (borderline – also: ${country.otherContinents.join(', ')}; can be changed in the JSON)` : ''}`);
  console.log(`  Flag:        assets/${generated.flag}`);
  console.log(`  Outline:     assets/${generated.outline} (${kb(coreSvg)})` + (core.dropped ? ` – ${core.dropped} of ${core.total} parts left out (more than ${args.km} km away)` : ''));
  console.log(`               assets/outlines/${lower}-full.svg (${kb(fullSvg)}) – complete, for "coreTerritoryOnly": false`);
  console.log('');
  console.log('  Flag colors (please check):');
  for (const c of mainColors) console.log(`    ${c.hex}  ${(c.share * 100).toFixed(1).padStart(5)} %`);
  if (minor.length) {
    console.log(`  Smaller color areas (not taken, below ${args.min} %):`);
    for (const c of minor) console.log(`    ${c.hex}  ${(c.share * 100).toFixed(1).padStart(5)} %   ← part of the flag? Then add it to "colors" or lower --min`);
  }
  console.log('');
  if (entry.hint === PLACEHOLDER_HINT) {
    console.log(`  Still to do: enter the "hint" for ${entry.name} in formats/countrivia/content.json.`);
    console.log('  Until then the country is skipped in the game.');
    console.log('');
  }
}

// Run only when started directly (npm run country), not when imported by the tests.
// Windows: paths may differ in upper/lower case (e.g. the drive letter).
const samePath = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);
if (process.argv[1] && samePath(fileURLToPath(import.meta.url), resolve(process.argv[1]))) {
  main().catch((err) => fail(err.message));
}
