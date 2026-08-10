/**
 * Location string -> coordinates, via OpenStreetMap Nominatim.
 * Nominatim's usage policy requires a real User-Agent and <= 1 request/second,
 * both of which are enforced here.
 */

const { fetchWithTimeout, sleep, retry } = require('./util');

let lastCallAt = 0;

async function throttle(minGapMs = 1100) {
  const wait = lastCallAt + minGapMs - Date.now();
  if (wait > 0) await sleep(wait);
  lastCallAt = Date.now();
}

/**
 * @param {string} location e.g. "Boise, ID" or "Austin, Texas, USA"
 * @returns {Promise<{lat:number, lon:number, displayName:string, boundingbox:string[]}>}
 */
async function geocode(location) {
  if (!location) throw new Error('geocode: location is required');

  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('q', location);
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('limit', '1');
  url.searchParams.set('addressdetails', '1');

  const result = await retry(async () => {
    await throttle();
    const response = await fetchWithTimeout(url.toString(), { timeout: 20000 });
    if (!response.ok) {
      throw new Error(`Nominatim returned HTTP ${response.status}`);
    }
    return response.json();
  });

  if (!Array.isArray(result) || result.length === 0) {
    throw new Error(`Could not geocode location: "${location}"`);
  }

  const hit = result[0];
  return {
    lat: parseFloat(hit.lat),
    lon: parseFloat(hit.lon),
    displayName: hit.display_name,
    city:
      hit.address?.city ||
      hit.address?.town ||
      hit.address?.village ||
      hit.address?.county ||
      '',
    region: hit.address?.state || '',
    country: hit.address?.country_code
      ? hit.address.country_code.toUpperCase()
      : '',
  };
}

module.exports = { geocode };
