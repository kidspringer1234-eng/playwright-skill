/**
 * Source: OpenStreetMap via the Overpass API.
 *
 * Free, no API key, and explicitly open data (ODbL) - this is the default
 * source. OSM business records carry `website`/`contact:website` tags, so an
 * absent tag is the primary "no website" signal. It is a weaker signal than
 * Google's (OSM data is volunteer-maintained and often incomplete), so every
 * lead still goes through verify.js before it is treated as qualified.
 */

const { fetchWithTimeout, retry, toE164, log } = require('../util');
const { osmFiltersFor, detectIndustry } = require('../categories');
const { geocode } = require('../geocode');

const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

function buildQuery({ lat, lon, radius, filters }) {
  const clauses = filters
    .map((filter) => `  nwr${filter}(around:${radius},${lat},${lon});`)
    .join('\n');
  // `out` parameter order is significant: <mode> <geometry> <limit>.
  // `body` carries tags plus node coordinates; `center` adds a point for ways.
  return `[out:json][timeout:90];\n(\n${clauses}\n);\nout body center 200;`;
}

async function runOverpass(query) {
  let lastError;
  for (const endpoint of ENDPOINTS) {
    try {
      return await retry(
        async () => {
          const response = await fetchWithTimeout(endpoint, {
            method: 'POST',
            timeout: 120000,
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ data: query }).toString(),
          });
          if (response.status === 429 || response.status === 504) {
            throw new Error(`Overpass busy (HTTP ${response.status})`);
          }
          if (!response.ok) {
            throw new Error(`Overpass returned HTTP ${response.status}`);
          }
          return response.json();
        },
        { attempts: 3, delay: 2000 },
      );
    } catch (error) {
      lastError = error;
      log(`   ! ${endpoint} failed: ${error.message}`);
    }
  }
  throw lastError || new Error('All Overpass endpoints failed');
}

function addressFrom(tags) {
  const parts = [tags['addr:housenumber'], tags['addr:street']].filter(Boolean);
  return {
    street: parts.join(' '),
    city: tags['addr:city'] || '',
    region: tags['addr:state'] || '',
    postcode: tags['addr:postcode'] || '',
    country: (tags['addr:country'] || '').toUpperCase(),
  };
}

function websiteFrom(tags) {
  const raw =
    tags.website ||
    tags['contact:website'] ||
    tags.url ||
    tags['website:official'] ||
    '';
  if (!raw) return '';
  return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
}

function socialFrom(tags) {
  const social = {};
  const facebook = tags['contact:facebook'] || tags.facebook;
  const instagram = tags['contact:instagram'] || tags.instagram;
  if (facebook) {
    social.facebook = facebook.startsWith('http')
      ? facebook
      : `https://facebook.com/${facebook.replace(/^@/, '')}`;
  }
  if (instagram) {
    social.instagram = instagram.startsWith('http')
      ? instagram
      : `https://instagram.com/${instagram.replace(/^@/, '')}`;
  }
  return social;
}

function categoryFrom(tags) {
  return (
    tags.craft ||
    tags.shop ||
    tags.office ||
    tags.amenity ||
    tags.healthcare ||
    tags.leisure ||
    ''
  ).replace(/_/g, ' ');
}

/**
 * @returns {Promise<Array>} raw lead records (pre-verification)
 */
async function search({ location, niche, radius = 15000, limit = 40 }) {
  const center = await geocode(location);
  const { industry, filters } = osmFiltersFor(niche);
  log(
    `   geocoded "${location}" -> ${center.lat.toFixed(4)}, ${center.lon.toFixed(4)}`,
  );

  const query = buildQuery({
    lat: center.lat,
    lon: center.lon,
    radius: Number(radius),
    filters,
  });
  const data = await runOverpass(query);
  const elements = Array.isArray(data.elements) ? data.elements : [];

  const leads = [];
  for (const element of elements) {
    const tags = element.tags || {};
    if (!tags.name) continue; // unnamed features are not businesses we can pitch

    const phone = tags.phone || tags['contact:phone'] || tags['contact:mobile'] || '';
    const address = addressFrom(tags);
    const category = categoryFrom(tags);

    leads.push({
      id: `osm-${element.type}-${element.id}`,
      name: tags.name,
      category,
      industry: detectIndustry(niche, category, tags.name),
      phone,
      phoneE164: toE164(phone),
      email: tags.email || tags['contact:email'] || '',
      ...address,
      lat: element.lat ?? element.center?.lat ?? null,
      lon: element.lon ?? element.center?.lon ?? null,
      website: websiteFrom(tags),
      social: socialFrom(tags),
      hours: tags.opening_hours || '',
      rating: null,
      reviews: null,
      source: 'osm',
      sourceUrl: `https://www.openstreetmap.org/${element.type}/${element.id}`,
      searchLocation: location,
      searchNiche: niche,
      searchIndustry: industry,
    });

    if (leads.length >= Number(limit) * 3) break; // over-fetch; verify.js prunes
  }

  return leads;
}

module.exports = { search };
