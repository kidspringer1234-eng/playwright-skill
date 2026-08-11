// prospect.js — turn raw OSM elements into scored, contactable prospects.

const { CATEGORIES } = require('./categories');
const { classify } = require('./overpass');
const { distanceKm } = require('./geo');

// A listing on one of these is NOT a website — it is exactly the situation
// we are selling against ("you only exist on Facebook").
const NOT_A_WEBSITE = [
  'facebook.com', 'fb.me', 'fb.com', 'instagram.com', 'twitter.com', 'x.com',
  'linkedin.com', 'tiktok.com', 'yelp.com', 'yellowpages.com', 'yell.com',
  'mapquest.com', 'tripadvisor.com', 'foursquare.com', 'nextdoor.com',
  'linktr.ee', 'google.com', 'business.site', 'sites.google.com',
  'doordash.com', 'ubereats.com', 'grubhub.com', 'seamless.com', 'slicelife.com',
  'toasttab.com', 'square.site', 'clover.com', 'booksy.com', 'vagaro.com',
  'styleseat.com', 'schedulicity.com', 'thumbtack.com', 'angi.com', 'angieslist.com',
  'homeadvisor.com', 'porch.com', 'houzz.com', 'bark.com', 'checkatrade.com',
  'wa.me', 'whatsapp.com', 'wixsite.com', 'weebly.com', 'blogspot.com',
];

const hostOf = (url) => {
  try {
    return new URL(url.startsWith('http') ? url : `https://${url}`).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
};

/** True if the URL is a real independent website rather than a directory profile. */
function isRealWebsite(url) {
  const host = hostOf(url);
  if (!host) return false;
  return !NOT_A_WEBSITE.some((d) => host === d || host.endsWith(`.${d}`));
}

/** Pull any website-ish tag off an OSM element. */
function websiteTags(tags) {
  const keys = ['website', 'contact:website', 'url', 'website:official', 'brand:website'];
  return keys.map((k) => tags[k]).filter(Boolean);
}

/** Social profiles are a positive signal: the owner already markets online. */
function socialTags(tags) {
  const out = {};
  const map = {
    facebook: ['contact:facebook', 'facebook'],
    instagram: ['contact:instagram', 'instagram'],
    twitter: ['contact:twitter', 'twitter'],
  };
  for (const [name, keys] of Object.entries(map)) {
    for (const k of keys) {
      if (tags[k]) { out[name] = tags[k]; break; }
    }
  }
  // A "website" tag pointing at Facebook is really a social link.
  for (const w of websiteTags(tags)) {
    const host = hostOf(w);
    if (host && (host.endsWith('facebook.com') || host === 'fb.me')) out.facebook = out.facebook || w;
    if (host && host.endsWith('instagram.com')) out.instagram = out.instagram || w;
  }
  return out;
}

function normalizePhone(raw) {
  if (!raw) return null;
  // Keep the first number if several are listed.
  const first = String(raw).split(/[;,/]/)[0].trim();
  return first || null;
}

/**
 * Convert one OSM element into a prospect record.
 * @returns {object|null} null if it is unusable (no name)
 */
function toProspect(el, origin) {
  const tags = el.tags || {};
  const name = tags.name || tags['name:en'] || tags.operator;
  if (!name) return null;

  const category = classify(tags);
  if (!category) return null;

  const lat = el.lat ?? el.center?.lat;
  const lon = el.lon ?? el.center?.lon;

  const sites = websiteTags(tags);
  const realSites = sites.filter(isRealWebsite);

  return {
    id: `${el.type}/${el.id}`,
    name,
    category,
    categoryLabel: CATEGORIES[category].label,
    phone: normalizePhone(tags.phone || tags['contact:phone'] || tags['contact:mobile'] || tags.mobile),
    email: normalizePhone(tags.email || tags['contact:email']),
    website: realSites[0] || null,
    listedLinks: sites,
    social: socialTags(tags),
    address: {
      street: [tags['addr:housenumber'], tags['addr:street']].filter(Boolean).join(' ') || null,
      city: tags['addr:city'] || null,
      state: tags['addr:state'] || tags['addr:province'] || null,
      postcode: tags['addr:postcode'] || null,
      country: tags['addr:country'] || null,
    },
    hours: tags.opening_hours || null,
    cuisine: tags.cuisine || null,
    description: tags.description || null,
    lat,
    lon,
    distanceKm: lat && origin ? Number(distanceKm(origin.lat, origin.lon, lat, lon).toFixed(1)) : null,
    osmUrl: `https://www.openstreetmap.org/${el.type}/${el.id}`,
    mapsUrl: lat ? `https://www.google.com/maps/search/?api=1&query=${lat},${lon}` : null,
    verification: { checked: false, hasWebsite: null, evidence: [] },
  };
}

/**
 * Score a prospect 0-100 on how worth pitching it is.
 * The score answers one question: how likely is a $500 cheque?
 */
function score(p) {
  let s = 0;
  const why = [];

  // Reachability is everything — a lead you cannot contact is worth zero.
  if (p.phone) { s += 25; why.push('has phone (+25)'); }
  if (p.email) { s += 20; why.push('has email (+20)'); }
  if (!p.phone && !p.email && !p.social.facebook) { why.push('no contact route (0)'); }

  // Industry willingness/ability to pay.
  const value = CATEGORIES[p.category]?.value || 3;
  s += value * 5;
  why.push(`${p.categoryLabel} demand (+${value * 5})`);

  // Already marketing on social = understands leads come from the internet,
  // and gives you a warm opening line.
  if (p.social.facebook) { s += 15; why.push('active on Facebook, no site (+15)'); }
  if (p.social.instagram) { s += 5; why.push('on Instagram (+5)'); }

  // A full address means the generated site can rank locally and carry a map.
  if (p.address.street && p.address.city) { s += 10; why.push('full address (+10)'); }
  if (p.hours) { s += 5; why.push('published hours (+5)'); }

  // Verified-by-search beats "OSM just did not have the tag".
  if (p.verification.checked && p.verification.hasWebsite === false) {
    s += 15; why.push('verified no site in search (+15)');
  }
  if (p.verification.hasWebsite === true) {
    s = Math.min(s, 10); why.push('SITE FOUND — not a prospect');
  }

  p.score = Math.max(0, Math.min(100, s));
  p.scoreReasons = why;
  return p;
}

/**
 * Filter raw elements down to scored, sorted, website-less prospects.
 * @param {object[]} elements raw OSM elements
 * @param {{lat:number, lon:number}} origin
 * @returns {{prospects:object[], stats:object}}
 */
function buildProspects(elements, origin) {
  let total = 0;
  let withSite = 0;
  const prospects = [];

  for (const el of elements) {
    const p = toProspect(el, origin);
    if (!p) continue;
    total++;
    if (p.website) { withSite++; continue; }
    // Must be contactable somehow, or you cannot sell to them.
    if (!p.phone && !p.email && !p.social.facebook) continue;
    prospects.push(score(p));
  }

  prospects.sort((a, b) => b.score - a.score || (a.distanceKm ?? 999) - (b.distanceKm ?? 999));

  return {
    prospects,
    stats: {
      businessesFound: total,
      withWebsite: withSite,
      withoutWebsite: total - withSite,
      contactableProspects: prospects.length,
      pctWithoutWebsite: total ? Math.round(((total - withSite) / total) * 100) : 0,
    },
  };
}

module.exports = { toProspect, score, buildProspects, isRealWebsite, NOT_A_WEBSITE, hostOf };
