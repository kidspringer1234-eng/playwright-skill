// http.js — shared fetch plumbing: identification, retries, backoff.

const pkg = require('../package.json');

// Public APIs (Nominatim, Overpass) require an identifying User-Agent.
// Override with PROSPECTOR_CONTACT so operators are reachable.
const CONTACT = process.env.PROSPECTOR_CONTACT || 'set PROSPECTOR_CONTACT env var';
const USER_AGENT = `website-prospector/${pkg.version} (${CONTACT})`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * fetch with exponential backoff on 429/5xx and network errors.
 * @param {string} url
 * @param {object} options fetch options
 * @param {{retries?:number, baseDelay?:number, timeout?:number}} cfg
 */
async function fetchRetry(url, options = {}, cfg = {}) {
  const { retries = 4, baseDelay = 2000, timeout = 180000 } = cfg;
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt > 0) {
      const wait = baseDelay * 2 ** (attempt - 1);
      console.error(`  ↻ retry ${attempt}/${retries} in ${wait / 1000}s — ${lastErr}`);
      await sleep(wait);
    }
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeout);
      const res = await fetch(url, {
        ...options,
        signal: ctrl.signal,
        headers: { 'User-Agent': USER_AGENT, ...(options.headers || {}) },
      }).finally(() => clearTimeout(timer));

      if (res.status === 429 || res.status >= 500) {
        lastErr = `HTTP ${res.status}`;
        continue;
      }
      return res;
    } catch (e) {
      lastErr = e.message;
    }
  }
  throw new Error(`Request failed after ${retries} retries: ${url} — ${lastErr}`);
}

/**
 * 403/407 almost never comes from Nominatim or Overpass themselves — it comes
 * from a proxy or firewall between you and them. Retrying will not help and
 * the fix is completely different, so name the real cause.
 * @param {number} status
 * @param {string} host
 * @returns {string} a hint to append to the error, or '' if not applicable
 */
function networkPolicyHint(status, host) {
  if (status !== 403 && status !== 407) return '';
  return (
    `\n\n   This is almost certainly your network blocking ${host} — a corporate proxy,` +
    `\n   VPN, or sandbox egress policy — rather than the service rejecting you.` +
    `\n   Retrying will not help. Try a different network, or ask whoever runs the` +
    `\n   proxy to allow ${host}.`
  );
}

module.exports = { USER_AGENT, CONTACT, sleep, fetchRetry, networkPolicyHint };
