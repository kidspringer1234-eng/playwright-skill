// overpass.js — query OpenStreetMap for local businesses in an area.

const { CATEGORIES } = require('./categories');
const { fetchRetry, sleep, networkPolicyHint } = require('./http');

// Mirrors are tried in order; the main instance is often busy.
const MIRRORS = (process.env.OVERPASS_URLS ||
  [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
  ].join(',')
).split(',');

/**
 * Build an Overpass QL query for the given categories around a point.
 * @param {string[]} categoryKeys
 * @param {{lat:number, lon:number, radiusKm:number}} area
 */
function buildQuery(categoryKeys, area) {
  const radiusM = Math.round(area.radiusKm * 1000);
  const clauses = [];
  for (const key of categoryKeys) {
    for (const [k, v] of CATEGORIES[key].tags) {
      // nwr = nodes, ways and relations: shops are mapped as all three.
      clauses.push(`  nwr["${k}"="${v}"](around:${radiusM},${area.lat},${area.lon});`);
    }
  }
  return `[out:json][timeout:180];\n(\n${clauses.join('\n')}\n);\nout center tags;`;
}

/**
 * Run an Overpass query, failing over between mirrors.
 * @returns {Promise<object[]>} raw OSM elements
 */
async function runQuery(query) {
  let lastErr;
  let blocked = false;
  for (const url of MIRRORS) {
    try {
      console.error(`  → querying ${new URL(url).host}`);
      const res = await fetchRetry(
        url,
        {
          method: 'POST',
          body: new URLSearchParams({ data: query }),
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        },
        { retries: 2, baseDelay: 5000 }
      );
      if (!res.ok) {
        lastErr = `HTTP ${res.status}`;
        blocked = blocked || !!networkPolicyHint(res.status, new URL(url).host);
        continue;
      }
      const json = await res.json();
      return json.elements || [];
    } catch (e) {
      lastErr = e.message;
      console.error(`  ✗ ${new URL(url).host}: ${e.message}`);
      await sleep(2000);
    }
  }
  throw new Error(
    `All Overpass mirrors failed (${lastErr}).` +
      (blocked
        ? networkPolicyHint(403, 'the Overpass mirrors')
        : ' Set OVERPASS_URLS to a reachable mirror if you know of one.')
  );
}

/** Which category key does this element belong to? */
function classify(tags) {
  for (const [key, def] of Object.entries(CATEGORIES)) {
    for (const [k, v] of def.tags) {
      if (tags[k] === v) return key;
    }
  }
  return null;
}

module.exports = { buildQuery, runQuery, classify, MIRRORS };
