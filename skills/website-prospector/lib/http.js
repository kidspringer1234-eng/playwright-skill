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

module.exports = { USER_AGENT, CONTACT, sleep, fetchRetry };
