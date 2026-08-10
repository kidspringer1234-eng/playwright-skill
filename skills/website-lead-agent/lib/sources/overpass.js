'use strict';

const { request } = require('../http');

const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.osm.ch/api/interpreter',
];

/**
 * OSM selectors for business types that (a) sell to consumers locally and
 * (b) plausibly close a $500 website deal. Anything chain-like or municipal is
 * excluded later in filter.js.
 */
const SELECTORS = [
  'nwr["shop"]',
  'nwr["craft"]',
  'nwr["office"~"^(estate_agent|insurance|lawyer|accountant|financial|employment_agency|travel_agent|architect|it|company)$"]',
  'nwr["amenity"~"^(restaurant|cafe|bar|pub|fast_food|ice_cream|veterinary|dentist|doctors|childcare|driving_school|animal_boarding)$"]',
  'nwr["healthcare"~"^(physiotherapist|chiropractor|podiatrist|optometrist|psychotherapist|alternative|dentist|doctor)$"]',
  'nwr["leisure"~"^(fitness_centre|dance|sports_centre)$"]',
  'nwr["tourism"~"^(guest_house|bed_and_breakfast|apartment)$"]',
];

/** Tag keys that mean "this business already has a web presence of its own". */
const WEBSITE_TAGS = [
  'website',
  'contact:website',
  'url',
  'website:menu',
  'contact:webpage',
];

function buildQuery({ lat, lon, radiusMeters, timeout = 90 }) {
  const around = `(around:${radiusMeters},${lat},${lon})`;
  const body = SELECTORS.map((sel) => `  ${sel}${around};`).join('\n');
  // `meta` gives us the last-edit timestamp, which is the only staleness signal
  // OSM offers — a record untouched for a decade is a weak lead.
  return `[out:json][timeout:${timeout}];\n(\n${body}\n);\nout meta center;`;
}

/**
 * Runs one Overpass query, failing over to the mirrors when an endpoint is
 * rate-limited or down. Returns raw OSM elements.
 */
async function fetchElements(params) {
  const query = buildQuery(params);
  const errors = [];

  for (const endpoint of ENDPOINTS) {
    try {
      const res = await request(endpoint, {
        method: 'POST',
        body: `data=${encodeURIComponent(query)}`,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        timeout: (params.timeout || 90) * 1000 + 15000,
        minIntervalMs: 2000,
        retries: 1,
      });

      if (res.status !== 200) {
        errors.push(`${endpoint} -> HTTP ${res.status}`);
        continue;
      }
      return JSON.parse(res.body).elements || [];
    } catch (err) {
      errors.push(`${endpoint} -> ${err.message}`);
    }
  }

  throw new Error(`All Overpass endpoints failed:\n  ${errors.join('\n  ')}`);
}

function hasWebsiteTag(tags) {
  return WEBSITE_TAGS.some((key) => {
    const value = tags[key];
    return typeof value === 'string' && value.trim().length > 0;
  });
}

module.exports = { fetchElements, buildQuery, hasWebsiteTag, SELECTORS, WEBSITE_TAGS };
