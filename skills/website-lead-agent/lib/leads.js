'use strict';

const { hasWebsiteTag } = require('./sources/overpass');
const { resolvePack, categoryLabel } = require('./categories');
const { parseOpeningHours } = require('./hours');

/**
 * Tag patterns that mean "not a $500 website prospect": franchises and chains
 * already have corporate sites, and disused/vacant records are dead records.
 */
const CHAIN_TAGS = ['brand', 'brand:wikidata', 'operator:wikidata', 'wikidata'];

function haversineMeters(a, b) {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.sin(dLon / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

/** Formats North American numbers; leaves everything else close to as-given. */
function formatPhone(raw) {
  if (!raw) return null;
  const first = String(raw).split(/[;,]/)[0].trim();
  const digits = first.replace(/\D/g, '');

  if (digits.length === 10) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  if (digits.length === 11 && digits.startsWith('1')) {
    return `(${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}`;
  }
  return first;
}

/** The `tel:` href form — digits only, with a leading + when international. */
function telHref(raw) {
  if (!raw) return null;
  const first = String(raw).split(/[;,]/)[0].trim();
  const digits = first.replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) return digits;
  const bare = digits.replace(/\D/g, '');
  if (bare.length === 10) return `+1${bare}`;
  if (bare.length === 11 && bare.startsWith('1')) return `+${bare}`;
  return bare ? `+${bare}` : null;
}

function pickTag(tags, keys) {
  for (const key of keys) {
    const value = tags[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
}

function buildAddress(tags) {
  const house = tags['addr:housenumber'];
  const street = tags['addr:street'];
  const city = tags['addr:city'];
  const state = tags['addr:state'];
  const postcode = tags['addr:postcode'];

  const line1 = [house, street].filter(Boolean).join(' ') || null;
  const line2 =
    [city, [state, postcode].filter(Boolean).join(' ')]
      .filter(Boolean)
      .join(', ') || null;

  return {
    line1,
    line2,
    city: city || null,
    state: state || null,
    postcode: postcode || null,
    full: [line1, line2].filter(Boolean).join(', ') || null,
    complete: Boolean(line1 && city),
  };
}

/**
 * Rejects records that cannot become a sale: unnamed features, chains, closed
 * businesses, and anything that already advertises a website.
 */
function isCandidate(element) {
  const tags = element.tags || {};
  if (!tags.name || tags.name.trim().length < 2) return false;
  if (hasWebsiteTag(tags)) return false;
  if (CHAIN_TAGS.some((key) => tags[key])) return false;
  if (Object.keys(tags).some((key) => /^(disused|abandoned|was|removed):/.test(key))) {
    return false;
  }
  if (tags.opening_hours === 'closed' || tags.access === 'private') return false;
  return true;
}

/**
 * Converts an OSM element into a lead record. `center` is the search origin, used
 * only to compute a distance for sorting.
 */
function normalize(element, { center, area } = {}) {
  const tags = element.tags || {};
  const lat = element.lat ?? (element.center && element.center.lat) ?? null;
  const lon = element.lon ?? (element.center && element.center.lon) ?? null;

  const pack = resolvePack(tags);
  const phone = pickTag(tags, ['phone', 'contact:phone', 'contact:mobile', 'mobile']);
  const email = pickTag(tags, ['email', 'contact:email']);
  const facebook = pickTag(tags, ['contact:facebook', 'facebook']);
  const instagram = pickTag(tags, ['contact:instagram', 'instagram']);
  const address = buildAddress(tags);

  const lead = {
    id: `${element.type}/${element.id}`,
    slug: slugify(tags.name),
    name: tags.name.trim(),
    category: categoryLabel(tags),
    packKey: pack.key,
    packLabel: pack.label,
    phone: formatPhone(phone),
    phoneRaw: phone || null,
    phoneHref: telHref(phone),
    email,
    facebook,
    instagram,
    address,
    city: address.city || (area && area.city) || null,
    state: address.state || (area && area.state) || null,
    lat,
    lon,
    hours: parseOpeningHours(tags.opening_hours),
    cuisine: pickTag(tags, ['cuisine']),
    lastEdited: element.timestamp || null,
    osmUrl: `https://www.openstreetmap.org/${element.type}/${element.id}`,
    mapUrl:
      lat && lon
        ? `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=18/${lat}/${lon}`
        : null,
    directionsUrl:
      lat && lon
        ? `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`
        : null,
    distanceMeters: center && lat && lon ? haversineMeters(center, { lat, lon }) : null,
    tags,
    verification: { status: 'unverified' },
  };

  const scored = score(lead);
  return { ...lead, ...scored };
}

function slugify(name) {
  return String(name)
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

/**
 * Ranks a lead 0-100 on how likely it is to become a $500 sale. Reachability
 * dominates: a business you cannot phone is not a lead, however good the fit.
 */
function score(lead) {
  const reasons = [];
  let total = 12;

  if (lead.phone) {
    total += 26;
    reasons.push('Direct phone number on file');
  } else {
    reasons.push('No phone number — harder to reach');
  }

  if (lead.email) {
    total += 6;
    reasons.push('Public email address available');
  }

  if (lead.facebook || lead.instagram) {
    total += 7;
    reasons.push('Active on social but has no site — already sold on being online');
  } else {
    total += 3;
    reasons.push('No web presence at all');
  }

  const pack = resolvePack(lead.tags || {});
  total += (pack.ticket || 1) * 6;
  if ((pack.ticket || 1) >= 3) {
    reasons.push(`${pack.label}: high customer value, easy ROI story`);
  }

  if (lead.address && lead.address.complete) {
    total += 9;
    reasons.push('Full street address for local SEO');
  }

  if (lead.hours && lead.hours.parsed) {
    total += 5;
    reasons.push('Opening hours listed — record is maintained');
  }

  if (lead.lastEdited) {
    const ageYears =
      (Date.now() - new Date(lead.lastEdited).getTime()) / (365.25 * 24 * 3600 * 1000);
    if (ageYears <= 2) {
      total += 7;
      reasons.push('OSM record updated within 2 years');
    } else if (ageYears > 6) {
      total -= 8;
      reasons.push('OSM record is stale (6+ years) — verify it is still open');
    }
  }

  // Proximity matters commercially: these are deals you close in person, and a
  // short drive is the difference between a site visit and a phone tag game.
  if (lead.distanceMeters != null) {
    const km = lead.distanceMeters / 1000;
    const penalty = Math.min(10, Math.round(km * 1.5));
    total -= penalty;
    if (penalty >= 6) reasons.push(`${km.toFixed(1)} km from your search centre`);
  }

  return { score: Math.max(0, Math.min(100, Math.round(total))), scoreReasons: reasons };
}

/** Normalizes, filters and ranks a batch of raw OSM elements. */
function buildLeads(elements, context = {}) {
  const seen = new Set();
  const leads = [];

  for (const element of elements) {
    if (!isCandidate(element)) continue;

    // OSM frequently holds the same business as both a node and a building way.
    const key = `${element.tags.name.toLowerCase()}|${element.tags['addr:housenumber'] || ''}|${element.tags['addr:street'] || ''}`;
    if (seen.has(key)) continue;
    seen.add(key);

    leads.push(normalize(element, context));
  }

  return leads.sort(
    (a, b) => b.score - a.score || (a.distanceMeters || 0) - (b.distanceMeters || 0),
  );
}

module.exports = {
  buildLeads,
  normalize,
  isCandidate,
  score,
  slugify,
  formatPhone,
  telHref,
  haversineMeters,
};
