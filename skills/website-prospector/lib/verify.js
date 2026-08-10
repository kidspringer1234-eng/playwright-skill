/**
 * Turns a claimed website field into a verified status.
 *
 * "No website listed" from a directory is a claim, not a fact - directories go
 * stale in both directions. Every lead gets an actual HTTP check so the pitch
 * is never built on a wrong premise (nothing kills a cold call faster than
 * "you don't have a website" when they do).
 *
 * Statuses:
 *   none        - no URL on the listing at all
 *   social_only - the "website" is a Facebook/Instagram/Linktree page
 *   directory   - the "website" points at Yelp/YellowPages/etc, not their own site
 *   broken      - DNS failure, connection refused, or a 4xx/5xx
 *   parked      - resolves, but it is a domain-parking / for-sale placeholder
 *   live_weak   - a real site with fixable problems (no HTTPS, not mobile-ready)
 *   live        - a real, healthy site (disqualified by default)
 */

const { fetchWithTimeout } = require('./util');

const SOCIAL_HOSTS = [
  'facebook.com',
  'fb.com',
  'fb.me',
  'instagram.com',
  'linktr.ee',
  'linkedin.com',
  'twitter.com',
  'x.com',
  'tiktok.com',
  'nextdoor.com',
  'about.me',
  'beacons.ai',
];

const DIRECTORY_HOSTS = [
  'yelp.com',
  'yellowpages.com',
  'bbb.org',
  'angi.com',
  'angieslist.com',
  'homeadvisor.com',
  'thumbtack.com',
  'houzz.com',
  'google.com',
  'business.site', // retired Google Business profile sites
  'businessprofile.google',
  'mapquest.com',
  'foursquare.com',
  'tripadvisor.com',
  'doordash.com',
  'ubereats.com',
  'grubhub.com',
  'square.site',
  'toasttab.com',
  'booksy.com',
  'vagaro.com',
  'schedulicity.com',
];

// Unambiguous parking/placeholder signals - these alone settle it.
const PARKED_MARKERS = [
  'this domain is for sale',
  'buy this domain',
  'domain for sale',
  'parked free',
  'parking page',
  'godaddy.com/domainfind',
  'future home of something quite cool',
  'sedoparking',
  'hugedomains',
  'account suspended',
  'website is currently unavailable',
];

// Weaker signals. A real, content-rich site can legitimately say "coming soon"
// about an event or a new location, so these only count on a thin page -
// otherwise we would tell a business their site is a placeholder when it isn't.
const SOFT_PARKED_MARKERS = ['under construction', 'coming soon'];
const SOFT_MARKER_MAX_LENGTH = 1200;

// Statuses that represent a real sales opportunity.
const QUALIFIED = new Set([
  'none',
  'social_only',
  'directory',
  'broken',
  'parked',
]);

function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '').toLowerCase();
  } catch (_) {
    return '';
  }
}

function matchesHost(host, list) {
  return list.some((entry) => host === entry || host.endsWith(`.${entry}`));
}

/**
 * @returns {Promise<{status:string, detail:string, finalUrl:string, signals:object}>}
 */
async function classifyWebsite(rawUrl, { timeout = 12000 } = {}) {
  if (!rawUrl || !String(rawUrl).trim()) {
    return { status: 'none', detail: 'No website on the listing', finalUrl: '', signals: {} };
  }

  const url = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
  const host = hostOf(url);

  if (matchesHost(host, SOCIAL_HOSTS)) {
    return {
      status: 'social_only',
      detail: `Social page only (${host})`,
      finalUrl: url,
      signals: { host },
    };
  }
  if (matchesHost(host, DIRECTORY_HOSTS)) {
    return {
      status: 'directory',
      detail: `Third-party listing only (${host})`,
      finalUrl: url,
      signals: { host },
    };
  }

  let response;
  try {
    response = await fetchWithTimeout(url, { timeout });
  } catch (error) {
    const reason = error.name === 'AbortError' ? 'timed out' : error.message;
    return {
      status: 'broken',
      detail: `Site unreachable (${reason})`,
      finalUrl: url,
      signals: { host },
    };
  }

  if (!response.ok) {
    return {
      status: 'broken',
      detail: `Site returns HTTP ${response.status}`,
      finalUrl: response.url || url,
      signals: { host, httpStatus: response.status },
    };
  }

  // A redirect can land somewhere that changes the verdict.
  const finalHost = hostOf(response.url || url);
  if (matchesHost(finalHost, SOCIAL_HOSTS)) {
    return {
      status: 'social_only',
      detail: `Redirects to a social page (${finalHost})`,
      finalUrl: response.url,
      signals: { host: finalHost },
    };
  }
  if (matchesHost(finalHost, DIRECTORY_HOSTS)) {
    return {
      status: 'directory',
      detail: `Redirects to a directory (${finalHost})`,
      finalUrl: response.url,
      signals: { host: finalHost },
    };
  }

  let html = '';
  try {
    html = await response.text();
  } catch (_) {
    html = '';
  }
  const lower = html.toLowerCase();
  const textLength = lower.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().length;

  const parkedHit =
    PARKED_MARKERS.find((marker) => lower.includes(marker)) ||
    (textLength < SOFT_MARKER_MAX_LENGTH
      ? SOFT_PARKED_MARKERS.find((marker) => lower.includes(marker))
      : undefined);

  if (parkedHit || textLength < 220) {
    return {
      status: 'parked',
      detail: parkedHit
        ? `Placeholder page ("${parkedHit}")`
        : 'Nearly empty page - placeholder or broken build',
      finalUrl: response.url || url,
      signals: { host: finalHost, textLength },
    };
  }

  // Real site: grade it. These are the upsell/rebuild signals.
  const signals = {
    host: finalHost,
    https: (response.url || url).startsWith('https://'),
    mobileReady: /<meta[^>]+name=["']viewport["']/i.test(html),
    hasTitle: /<title[^>]*>[^<]{3,}<\/title>/i.test(html),
    textLength,
  };
  const weaknesses = [];
  if (!signals.https) weaknesses.push('no HTTPS');
  if (!signals.mobileReady) weaknesses.push('not mobile-responsive');
  if (!signals.hasTitle) weaknesses.push('no page title (invisible in search)');
  if (textLength < 900) weaknesses.push('almost no content');

  if (weaknesses.length) {
    return {
      status: 'live_weak',
      detail: `Live site with problems: ${weaknesses.join(', ')}`,
      finalUrl: response.url || url,
      signals: { ...signals, weaknesses },
    };
  }

  return {
    status: 'live',
    detail: 'Healthy modern site - not a fit for this offer',
    finalUrl: response.url || url,
    signals,
  };
}

function isQualified(status, { includeWeak = false } = {}) {
  if (QUALIFIED.has(status)) return true;
  return includeWeak && status === 'live_weak';
}

module.exports = { classifyWebsite, isQualified, QUALIFIED, SOCIAL_HOSTS, DIRECTORY_HOSTS };
