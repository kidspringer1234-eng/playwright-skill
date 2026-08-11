// geo.js — turn a place name into coordinates using OSM Nominatim.

const { sleep, fetchRetry, networkPolicyHint } = require('./http');

const NOMINATIM = 'https://nominatim.openstreetmap.org/search';

/**
 * Geocode a free-text location ("Austin, TX", "90210", "Leeds UK").
 * Nominatim's usage policy caps this at 1 request/second with a real
 * User-Agent — both are honoured here.
 * @param {string} query
 * @returns {Promise<{name:string, lat:number, lon:number, bbox:number[]}>}
 */
async function geocode(query) {
  const url = `${NOMINATIM}?q=${encodeURIComponent(query)}&format=jsonv2&limit=1&addressdetails=1`;
  const res = await fetchRetry(url, { headers: { Accept: 'application/json' } }, { retries: 3, baseDelay: 2000 });
  if (!res.ok) {
    throw new Error(
      `Geocoding failed: ${res.status} ${res.statusText} for "${query}"` +
        networkPolicyHint(res.status, 'nominatim.openstreetmap.org')
    );
  }
  const rows = await res.json();
  if (!rows.length) throw new Error(`Could not find a place called "${query}"`);
  const r = rows[0];
  await sleep(1100); // stay inside the 1 req/sec policy
  return {
    name: r.display_name,
    lat: parseFloat(r.lat),
    lon: parseFloat(r.lon),
    // Nominatim: [south, north, west, east] as strings
    bbox: r.boundingbox.map(Number),
    address: r.address || {},
  };
}

/** Kilometres between two lat/lon points (haversine). */
function distanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

module.exports = { geocode, distanceKm };
