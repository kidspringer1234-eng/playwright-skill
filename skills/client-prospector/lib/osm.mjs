/**
 * OpenStreetMap data access: geocode a place name, pull every named business
 * around it, and keep the ones with no website on record.
 *
 * OSM is open data (ODbL). Both endpoints are volunteer-run and rate limited,
 * so we send a real User-Agent and make one request at a time.
 */

import { classify, NICHE_VALUE } from './niches.mjs';

const USER_AGENT = 'client-prospector/1.0 (Claude Code skill; local business prospecting)';
const NOMINATIM = 'https://nominatim.openstreetmap.org/search';
const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Resolve "Springfield, IL" to coordinates. */
export async function geocode(place) {
  const url = `${NOMINATIM}?q=${encodeURIComponent(place)}&format=json&limit=1&addressdetails=1`;
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Geocoding failed (${res.status}). Nominatim may be rate limiting - wait a minute and retry.`);
  const [hit] = await res.json();
  if (!hit) throw new Error(`Could not find "${place}". Try a more specific query, e.g. "Springfield, Illinois, USA".`);
  return {
    lat: Number(hit.lat),
    lon: Number(hit.lon),
    displayName: hit.display_name,
    city: hit.address?.city || hit.address?.town || hit.address?.village || hit.address?.county || place,
    state: hit.address?.state || '',
    country: hit.address?.country_code?.toUpperCase() || '',
  };
}

/**
 * Every named business within `radius` metres. We fetch broadly and filter in
 * JS rather than in Overpass QL - one round trip, and far easier to tune.
 */
const SELECTORS = ['"shop"', '"craft"', '"office"', '"healthcare"', '"amenity"~"^(restaurant|fast_food|cafe|bar|pub|ice_cream|dentist|doctors|clinic|veterinary|childcare|kindergarten|driving_school)$"', '"leisure"~"^(fitness_centre|sports_centre|dance)$"', '"tourism"~"^(hotel|guest_house|motel)$"'];

export async function fetchBusinesses({ lat, lon, radius = 15000, timeout = 120 }) {
  const body = [
    `[out:json][timeout:${timeout}];`,
    '(',
    ...SELECTORS.map((sel) => `  nwr(around:${radius},${lat},${lon})["name"][${sel}];`),
    ');',
    'out center tags;',
  ].join('\n');

  let lastError;
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'User-Agent': USER_AGENT, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ data: body }),
      });
      if (res.status === 429 || res.status === 504) throw new Error(`Overpass busy (${res.status})`);
      if (!res.ok) throw new Error(`Overpass error ${res.status}`);
      const json = await res.json();
      return json.elements || [];
    } catch (err) {
      lastError = err;
      await sleep(2000);
    }
  }
  throw new Error(`All Overpass endpoints failed. Last error: ${lastError?.message}. Try again in a minute or reduce --radius.`);
}

const WEBSITE_TAGS = ['website', 'contact:website', 'url', 'website:menu', 'contact:url'];
const SOCIAL_TAGS = ['contact:facebook', 'facebook', 'contact:instagram', 'instagram'];

function firstTag(tags, keys) {
  for (const key of keys) if (tags[key]) return tags[key];
  return '';
}

function buildAddress(tags) {
  const line1 = [tags['addr:housenumber'], tags['addr:street']].filter(Boolean).join(' ');
  const line2 = [tags['addr:city'], tags['addr:state'], tags['addr:postcode']].filter(Boolean).join(', ');
  return { line1, line2, full: [line1, line2].filter(Boolean).join(', ') };
}

export function normalizePhone(raw) {
  if (!raw) return { display: '', dial: '' };
  const display = raw.split(';')[0].trim();
  const digits = display.replace(/[^\d+]/g, '');
  return { display, dial: digits };
}

/** Turn a raw OSM element into a prospect record, or null if not a prospect. */
export function toProspect(element, origin) {
  const tags = element.tags || {};
  const name = tags.name?.trim();
  if (!name) return null;

  const niche = classify(tags);
  if (!niche) return null;

  const website = firstTag(tags, WEBSITE_TAGS);
  if (website) return null; // Already has a site on record - not a prospect.

  const phone = normalizePhone(firstTag(tags, ['phone', 'contact:phone', 'contact:mobile', 'mobile']));
  const email = firstTag(tags, ['email', 'contact:email']);
  const social = firstTag(tags, SOCIAL_TAGS);
  const address = buildAddress(tags);
  const lat = element.lat ?? element.center?.lat;
  const lon = element.lon ?? element.center?.lon;

  return {
    id: `${element.type}/${element.id}`,
    name,
    niche,
    phone: phone.display,
    phoneDial: phone.dial,
    email,
    social,
    address: address.full,
    street: address.line1,
    city: tags['addr:city'] || origin?.city || '',
    state: tags['addr:state'] || origin?.state || '',
    postcode: tags['addr:postcode'] || '',
    country: origin?.country || '',
    hours: tags.opening_hours || '',
    cuisine: tags.cuisine || '',
    lat,
    lon,
    osmUrl: `https://www.openstreetmap.org/${element.type}/${element.id}`,
    mapsUrl: lat && lon ? `https://www.google.com/maps/search/?api=1&query=${lat},${lon}` : '',
    score: 0,
    verified: 'unchecked',
    verifiedNote: '',
  };
}

/**
 * Higher score = better lead. Reachability matters most: a business you cannot
 * phone is not a business you can sell to this week.
 */
export function scoreProspect(p) {
  let score = NICHE_VALUE[p.niche] ?? 3;
  if (p.phone) score += 12;
  if (p.email) score += 4;
  if (p.street) score += 3;
  if (p.hours) score += 2; // Maintained hours suggest someone still tends the listing.
  if (p.social) score += 3; // Already sells online - an easier "you are halfway there" pitch.
  return score;
}

/**
 * OSM routinely holds the same business as both a node and a building way,
 * with slightly different addresses. Key on the name and town only: two
 * unrelated businesses sharing a name in one town is rare, and branches of one
 * chain are a single sales conversation anyway. Keep the richest record.
 */
export function dedupe(prospects) {
  const seen = new Map();
  for (const p of prospects) {
    const key = `${p.name.toLowerCase().replace(/[^a-z0-9]/g, '')}|${p.city.toLowerCase()}`;
    const existing = seen.get(key);
    if (!existing || p.score > existing.score) seen.set(key, p);
  }
  return [...seen.values()];
}
