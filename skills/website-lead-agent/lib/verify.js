'use strict';

/**
 * OSM's "no website tag" is a claim, not a fact — the tag is often simply
 * missing on a business that has had a site for years. Selling against a bad
 * list wastes calls, so every lead is checked against a live web search before
 * it reaches the pitch stage.
 */

const { request, sleep } = require('./http');

/** Hosts that list a business without being the business's own website. */
const DIRECTORY_HOSTS = [
  'yelp.', 'facebook.', 'fb.com', 'instagram.', 'twitter.', 'x.com',
  'linkedin.', 'tiktok.', 'pinterest.', 'youtube.', 'nextdoor.',
  'mapquest.', 'yellowpages.', 'superpages.', 'whitepages.', 'manta.',
  'bbb.org', 'tripadvisor.', 'foursquare.', 'opentable.', 'doordash.',
  'grubhub.', 'ubereats.', 'seamless.', 'slicelife.', 'toasttab.',
  'chownow.', 'menupix.', 'allmenus.', 'zomato.', 'yellowbook.',
  'angi.com', 'angieslist.', 'homeadvisor.', 'thumbtack.', 'porch.com',
  'houzz.', 'buildzoom.', 'chamberofcommerce.com', 'cylex', 'bizapedia.',
  'healthgrades.', 'zocdoc.', 'vitals.com', 'webmd.', 'wellness.com',
  'ratemds.', 'vagaro.', 'booksy.', 'styleseat.', 'schedulicity.',
  'groupon.', 'indeed.', 'glassdoor.', 'ziprecruiter.', 'craigslist.',
  'apple.com', 'google.', 'bing.com', 'duckduckgo.', 'wikipedia.',
  'openstreetmap.', 'waze.com', 'trustpilot.', 'birdeye.', 'alignable.',
  'expedia.', 'booking.com', 'airbnb.', 'vrbo.', 'hotels.com',
  'carfax.', 'repairpal.', 'goodyear.', 'yellow.place', 'hotfrog.',
  'ezlocal.', 'citysearch.', 'merchantcircle.', 'brownbook.',
];

const SOCIAL_HOSTS = ['facebook.', 'instagram.', 'tiktok.', 'linkedin.'];

const STOP_WORDS = new Set([
  'the', 'and', 'of', 'llc', 'inc', 'co', 'corp', 'company', 'ltd', 'group',
  'services', 'service', 'shop', 'store', 'center', 'centre', 'studio',
  'salon', 'llp', 'pllc', 'pc', 'pa', 'dba', 'your', 'best', 'new',
]);

function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Matches on domain labels, not substrings. A naive `includes` check calls
 * "delgadoplumbing.com" a directory because it contains "bing.com", which
 * silently discards exactly the leads worth having.
 */
function hostMatches(host, needle) {
  const target = needle.replace(/\.$/, '').toLowerCase();
  if (target.includes('.')) {
    return host === target || host.endsWith(`.${target}`);
  }
  return host.split('.').includes(target);
}

function isDirectory(host) {
  return DIRECTORY_HOSTS.some((needle) => hostMatches(host, needle));
}

function isSocial(host) {
  return SOCIAL_HOSTS.some((needle) => hostMatches(host, needle));
}

/** Distinctive lowercase tokens from a business name. */
function nameTokens(name) {
  return String(name)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length >= 3 && !STOP_WORDS.has(token));
}

/**
 * Decides whether `host` looks like it belongs to `name` — the test that turns
 * a search result into evidence that the business already has a website.
 */
function hostMatchesName(host, name) {
  const bare = host.split('.')[0].replace(/[^a-z0-9]/g, '');
  const tokens = nameTokens(name);
  if (!tokens.length || !bare) return false;

  const joined = tokens.join('');
  if (joined.length >= 5 && bare.includes(joined)) return true;
  if (bare.length >= 5 && joined.includes(bare)) return true;

  const initials = tokens.map((t) => t[0]).join('');
  if (initials.length >= 3 && bare === initials) return true;

  return tokens.some((token) => token.length >= 4 && bare.includes(token));
}

/** Pulls result URLs out of the DuckDuckGo HTML endpoint's markup. */
function extractResultUrls(html) {
  const urls = new Set();
  const pattern = /href="(https?:\/\/[^"]+|\/\/duckduckgo\.com\/l\/\?uddg=[^"]+)"/g;
  let match;

  while ((match = pattern.exec(html)) !== null) {
    let href = match[1];
    if (href.startsWith('//')) href = `https:${href}`;

    // DuckDuckGo wraps outbound links in a redirector.
    const wrapped = href.match(/[?&]uddg=([^&]+)/);
    if (wrapped) {
      try {
        href = decodeURIComponent(wrapped[1]);
      } catch {
        continue;
      }
    }
    if (/^https?:\/\//.test(href)) urls.add(href);
  }

  return [...urls];
}

async function searchHtml(query) {
  const res = await request(
    `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`,
    {
      headers: {
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      minIntervalMs: 3000,
      retries: 2,
    },
  );
  if (res.status !== 200) throw new Error(`search responded ${res.status}`);
  return res.body;
}

/**
 * Verifies one lead.
 *
 * @returns {{status: string, ownSite: string|null, social: string[],
 *            directories: string[], checkedQuery: string, note: string}}
 */
async function verifyLead(lead, options = {}) {
  const place = [lead.city, lead.state].filter(Boolean).join(' ');
  const query = `"${lead.name}" ${place}`.trim();

  const verification = {
    status: 'inconclusive',
    ownSite: null,
    social: [],
    directories: [],
    checkedQuery: query,
    checkedAt: new Date().toISOString(),
    note: '',
  };

  let html;
  try {
    html = await searchHtml(query);
  } catch (err) {
    verification.note = `Search failed: ${err.message}`;
    return verification;
  }

  const hosts = extractResultUrls(html)
    .map(hostOf)
    .filter(Boolean);

  const candidates = [];
  for (const host of hosts) {
    if (isSocial(host) && !verification.social.includes(host)) {
      verification.social.push(host);
    }
    if (isDirectory(host)) {
      if (!verification.directories.includes(host)) verification.directories.push(host);
      continue;
    }
    if (hostMatchesName(host, lead.name) && !candidates.includes(host)) {
      candidates.push(host);
    }
  }

  if (candidates.length) {
    verification.status = 'has-website';
    verification.ownSite = `https://${candidates[0]}`;
    verification.note = `Search turned up what looks like their own site (${candidates[0]}). Skip this one.`;
    return verification;
  }

  if (!hosts.length) {
    verification.note =
      'Search returned no parseable results — the endpoint may have rate-limited us. Re-run verification later.';
    return verification;
  }

  verification.status = verification.social.length ? 'social-only' : 'no-website';
  verification.note = verification.social.length
    ? `Found on ${verification.social.join(', ')} but no site of their own — strong lead.`
    : 'No own domain and no social profile found — invisible online.';

  if (options.strict && verification.status === 'no-website' && hosts.length < 3) {
    verification.status = 'inconclusive';
    verification.note = 'Too few search results to be confident. Check by hand.';
  }

  return verification;
}

/** Verifies a batch, keeping to a polite request rate. */
async function verifyLeads(leads, options = {}) {
  const { onProgress, limit = leads.length } = options;
  const output = [];

  for (let i = 0; i < leads.length; i++) {
    const lead = leads[i];
    if (i >= limit) {
      output.push(lead);
      continue;
    }

    const verification = await verifyLead(lead, options);
    const adjusted = { ...lead, verification };

    if (verification.status === 'has-website') adjusted.score = Math.max(0, lead.score - 60);
    if (verification.status === 'social-only') adjusted.score = Math.min(100, lead.score + 5);

    output.push(adjusted);
    if (onProgress) onProgress(adjusted, i + 1, Math.min(limit, leads.length));
    await sleep(400);
  }

  return output.sort((a, b) => b.score - a.score);
}

module.exports = {
  verifyLead,
  verifyLeads,
  hostMatches,
  hostMatchesName,
  extractResultUrls,
  isDirectory,
  nameTokens,
  DIRECTORY_HOSTS,
};
