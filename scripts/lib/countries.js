// Country names (English), ISO codes and continent suggestion.
import { createRequire } from 'node:module';
import isoCountries from 'i18n-iso-countries';
import { countries as countryList } from 'countries-list';

const require = createRequire(import.meta.url);
isoCountries.registerLocale(require('i18n-iso-countries/langs/en.json'));

export const CONTINENTS = ['Europe', 'Asia', 'Africa', 'North America', 'South America', 'Oceania'];
const CONTINENT_NAMES = { EU: 'Europe', AS: 'Asia', AF: 'Africa', NA: 'North America', SA: 'South America', OC: 'Oceania' };

export function lookupCountry(isoInput) {
  const iso = String(isoInput ?? '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(iso) || !isoCountries.isValid(iso)) return null;
  const info = countryList[iso];
  const all = (info?.continents ?? [info?.continent]).filter(Boolean);
  return {
    iso,
    // Short common name ("Vietnam" rather than "Viet Nam" where an alias exists)
    name: info?.name ?? isoCountries.getName(iso, 'en'),
    numeric: isoCountries.alpha2ToNumeric(iso),
    continent: CONTINENT_NAMES[info?.continent] ?? null,
    otherContinents: all.map((c) => CONTINENT_NAMES[c]).filter((c) => c && c !== CONTINENT_NAMES[info?.continent]),
  };
}

/** Continent for the world map (by ISO numeric code). */
export function mapContinent(numeric) {
  const iso = numeric ? isoCountries.numericToAlpha2(numeric) : null;
  if (!iso) return null;
  // Entirely Asia on the map, otherwise "Europe" would light up all the way to Siberia
  if (['RU', 'TR', 'KZ'].includes(iso)) return 'Asia';
  return CONTINENT_NAMES[countryList[iso]?.continent] ?? null;
}
