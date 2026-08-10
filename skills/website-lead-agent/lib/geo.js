'use strict';

const { getJson } = require('./http');

const NOMINATIM = 'https://nominatim.openstreetmap.org/search';

/**
 * Turns "Springfield, IL" into a search centre. Accepts raw "lat,lon" pairs too
 * so a user who already knows their coordinates can skip the network call.
 */
async function geocode(location) {
  const coords = String(location)
    .trim()
    .match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
  if (coords) {
    return {
      lat: Number(coords[1]),
      lon: Number(coords[2]),
      label: `${coords[1]}, ${coords[2]}`,
    };
  }

  const url = `${NOMINATIM}?q=${encodeURIComponent(location)}&format=json&limit=1&addressdetails=1`;
  const results = await getJson(url, { minIntervalMs: 1100 });

  if (!results.length) {
    throw new Error(
      `Could not geocode "${location}". Try adding a state or country, or pass "lat,lon".`,
    );
  }

  const hit = results[0];
  const address = hit.address || {};
  return {
    lat: Number(hit.lat),
    lon: Number(hit.lon),
    label: hit.display_name,
    city:
      address.city || address.town || address.village || address.hamlet || null,
    state: address.state || null,
    postcode: address.postcode || null,
    country: address.country_code ? address.country_code.toUpperCase() : null,
  };
}

module.exports = { geocode };
