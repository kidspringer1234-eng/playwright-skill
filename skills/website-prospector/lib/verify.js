// verify.js — confirm a prospect really has no website, using a real browser.
//
// Why this step exists: a missing `website` tag in OpenStreetMap means nobody
// added one, not that none exists. Pitching "you don't have a website" to
// someone who does is the fastest way to burn a lead. So before you build
// anything, check.

// Playwright is loaded lazily so the pure helpers below (and the offline test
// suite) work before `npm run setup` has been run.
const loadChromium = () => {
  try {
    return require('playwright').chromium;
  } catch {
    throw new Error('Playwright is not installed. Run: npm run setup');
  }
};

const { isRealWebsite, hostOf } = require('./prospect');
const { slugify } = require('./site');
const { sleep } = require('./http');

const digits = (s) => String(s || '').replace(/\D/g, '');

/** Candidate domains an owner would plausibly have registered. */
function guessDomains(p) {
  const base = slugify(p.name).replace(/-/g, '');
  const hyphen = slugify(p.name);
  const tlds = ['com', 'net', 'co.uk', 'biz'];
  const out = new Set();
  for (const t of tlds) {
    out.add(`${base}.${t}`);
    if (hyphen !== base) out.add(`${hyphen}.${t}`);
  }
  return [...out].slice(0, 8);
}

/** Does this page look like it belongs to this business? */
function pageMatchesBusiness(html, p) {
  const text = html.toLowerCase();
  // Compare digits-only so "(555) 014-2" and "5550142" both match.
  const phone = digits(p.phone).slice(-7);
  if (phone && digits(text).includes(phone)) return 'phone match';
  // Compare on the distinctive words of the name, not stopwords.
  const words = p.name
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 3 && !['the', 'and', 'llc', 'inc', 'ltd', 'shop', 'store'].includes(w));
  if (words.length && words.every((w) => text.includes(w))) return 'name match';
  return null;
}

/** Try likely domains directly — cheap and catches most real sites. */
async function checkGuessedDomains(p) {
  const evidence = [];
  for (const domain of guessDomains(p)) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 8000);
      const res = await fetch(`https://${domain}`, {
        signal: ctrl.signal,
        redirect: 'follow',
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; website-prospector)' },
      }).finally(() => clearTimeout(t));
      if (!res.ok) continue;
      const html = (await res.text()).slice(0, 200000);
      const match = pageMatchesBusiness(html, p);
      if (match) {
        evidence.push({ source: 'domain-guess', url: `https://${domain}`, reason: match });
        return { hasWebsite: true, url: `https://${domain}`, evidence };
      }
      evidence.push({ source: 'domain-guess', url: `https://${domain}`, reason: 'resolved but not this business' });
    } catch {
      /* NXDOMAIN / timeout / TLS error — treat as "no site here" */
    }
  }
  return { hasWebsite: false, url: null, evidence };
}

/**
 * Search the open web for the business and look for an official site among
 * the results, ignoring directory and social profiles.
 */
async function searchForSite(page, p) {
  const area = p.address.city || p.address.state || '';
  const query = `"${p.name}" ${area} ${p.phone || ''}`.trim();
  const evidence = [];

  await page.goto(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`, {
    waitUntil: 'domcontentloaded',
    timeout: 30000,
  });

  const links = await page.$$eval('a.result__a, a.result__url', (as) =>
    as.map((a) => a.getAttribute('href')).filter(Boolean)
  );

  // DuckDuckGo wraps results in a redirect; pull out the real target.
  const hosts = new Set();
  for (const href of links) {
    let target = href;
    const m = href.match(/[?&]uddg=([^&]+)/);
    if (m) target = decodeURIComponent(m[1]);
    if (!/^https?:/.test(target)) continue;
    if (!isRealWebsite(target)) continue;
    const h = hostOf(target);
    if (h) hosts.add(`https://${h}`);
  }

  for (const url of [...hosts].slice(0, 5)) {
    try {
      const res = await page.request.get(url, { timeout: 12000 });
      if (!res.ok()) continue;
      const html = (await res.text()).slice(0, 200000);
      const match = pageMatchesBusiness(html, p);
      if (match) {
        evidence.push({ source: 'search', url, reason: match });
        return { hasWebsite: true, url, evidence };
      }
      evidence.push({ source: 'search', url, reason: 'not this business' });
    } catch {
      /* unreachable result — ignore */
    }
  }

  evidence.push({ source: 'search', url: null, reason: `no official site in results for: ${query}` });
  return { hasWebsite: false, url: null, evidence };
}

/**
 * Verify a batch of prospects. Mutates each record's `verification` block.
 * @param {object[]} prospects
 * @param {{headless?:boolean, delayMs?:number, onProgress?:Function}} opts
 */
async function verifyProspects(prospects, opts = {}) {
  const { headless = true, delayMs = 2500, onProgress } = opts;
  const browser = await loadChromium().launch({
    headless,
    ...(process.env.PLAYWRIGHT_CHROMIUM_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH } : {}),
  });
  const context = await browser.newContext({
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
  });
  const page = await context.newPage();

  try {
    for (let i = 0; i < prospects.length; i++) {
      const p = prospects[i];
      let result = await checkGuessedDomains(p);
      if (!result.hasWebsite) {
        try {
          const searched = await searchForSite(page, p);
          result = { ...searched, evidence: [...result.evidence, ...searched.evidence] };
        } catch (e) {
          result.evidence.push({ source: 'search', url: null, reason: `search failed: ${e.message}` });
        }
      }
      p.verification = {
        checked: true,
        hasWebsite: result.hasWebsite,
        foundUrl: result.url,
        evidence: result.evidence,
        checkedAt: new Date().toISOString(),
      };
      if (result.hasWebsite) p.website = result.url;
      if (onProgress) onProgress(p, i + 1, prospects.length);
      await sleep(delayMs); // be a polite citizen of the search engine
    }
  } finally {
    await browser.close();
  }
  return prospects;
}

/**
 * Scroll the whole page once, then return to the top.
 * A full-page screenshot does not move the viewport, so any content revealed
 * by IntersectionObserver would otherwise photograph as blank.
 */
async function primeLazyContent(page) {
  await page.evaluate(async () => {
    // Pages commonly set `scroll-behavior: smooth`, which animates every jump
    // and means the scroll never lands where we asked before the next step.
    const root = document.documentElement;
    const prior = root.style.scrollBehavior;
    root.style.scrollBehavior = 'auto';

    const step = window.innerHeight * 0.75;
    for (let y = 0; y < document.body.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 120));
    }
    window.scrollTo(0, 0);
    // Let any reveal transitions finish before the shutter opens.
    await new Promise((r) => setTimeout(r, 900));
    root.style.scrollBehavior = prior;
  });
}

/** Screenshot a generated site — desktop and phone — for the pitch email. */
async function screenshotSite(fileUrl, outDir, slug, opts = {}) {
  const browser = await loadChromium().launch({
    headless: opts.headless === false ? false : true,
    ...(process.env.PLAYWRIGHT_CHROMIUM_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH } : {}),
  });
  const shots = [];
  try {
    const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await desktop.goto(fileUrl, { waitUntil: 'networkidle', timeout: 30000 }).catch(() => desktop.goto(fileUrl));
    await primeLazyContent(desktop);
    const d = `${outDir}/${slug}-desktop.png`;
    await desktop.screenshot({ path: d, fullPage: true });
    shots.push(d);

    const mobile = await browser.newPage({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    });
    await mobile.goto(fileUrl, { waitUntil: 'networkidle', timeout: 30000 }).catch(() => mobile.goto(fileUrl));
    await primeLazyContent(mobile);
    const m = `${outDir}/${slug}-mobile.png`;
    await mobile.screenshot({ path: m, fullPage: false });
    shots.push(m);
  } finally {
    await browser.close();
  }
  return shots;
}

module.exports = { verifyProspects, screenshotSite, guessDomains, pageMatchesBusiness };
