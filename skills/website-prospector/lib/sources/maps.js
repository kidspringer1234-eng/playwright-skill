/**
 * Source: Google Maps search results, read with Playwright.
 *
 * Fallback for when there is no Places API key and OSM coverage is thin.
 * Slower and more brittle than the other two sources (Google's DOM changes
 * often, and datacenter IPs frequently hit consent walls), so it is never the
 * default. Selectors below are written defensively with several fallbacks.
 *
 * Reuses the sibling playwright-skill's Chromium install when present.
 */

const path = require('path');
const { toE164, sleep, log } = require('../util');
const { detectIndustry } = require('../categories');

function requirePlaywright() {
  const candidates = [
    'playwright',
    path.resolve(__dirname, '../../../playwright-skill/node_modules/playwright'),
  ];
  for (const candidate of candidates) {
    try {
      return require(candidate);
    } catch (_) {
      /* try next */
    }
  }
  throw new Error(
    'Playwright is not installed. Run: cd ../playwright-skill && npm run setup',
  );
}

async function dismissConsent(page) {
  const selectors = [
    'button[aria-label*="Accept all" i]',
    'button[aria-label*="Reject all" i]',
    'form[action*="consent"] button',
    'button:has-text("Accept all")',
    'button:has-text("Reject all")',
  ];
  for (const selector of selectors) {
    try {
      const button = page.locator(selector).first();
      if (await button.isVisible({ timeout: 1500 })) {
        await button.click({ timeout: 3000 });
        await page.waitForTimeout(1200);
        return true;
      }
    } catch (_) {
      /* not present */
    }
  }
  return false;
}

async function scrollFeed(page, targetCount) {
  const feed = page.locator('div[role="feed"]').first();
  let previous = 0;
  for (let i = 0; i < 20; i++) {
    const count = await page.locator('div[role="feed"] a[href*="/maps/place/"]').count();
    if (count >= targetCount || (count === previous && i > 2)) break;
    previous = count;
    try {
      await feed.evaluate((node) => node.scrollBy(0, node.scrollHeight));
    } catch (_) {
      await page.mouse.wheel(0, 2000);
    }
    await page.waitForTimeout(1400);
  }
}

async function readDetailPanel(page) {
  const readAria = async (prefix) => {
    try {
      const node = page.locator(`button[aria-label^="${prefix}"]`).first();
      if (await node.count()) {
        const label = await node.getAttribute('aria-label');
        return (label || '').replace(new RegExp(`^${prefix}\\s*`), '').trim();
      }
    } catch (_) {
      /* absent */
    }
    return '';
  };

  const name = await page
    .locator('h1')
    .first()
    .textContent()
    .then((t) => (t || '').trim())
    .catch(() => '');

  let website = '';
  try {
    const link = page.locator('a[data-item-id="authority"]').first();
    if (await link.count()) website = (await link.getAttribute('href')) || '';
  } catch (_) {
    /* absent */
  }

  const address = await readAria('Address:');
  const phone = await readAria('Phone:');

  let category = '';
  try {
    const chip = page.locator('button[jsaction*="category"]').first();
    if (await chip.count()) category = ((await chip.textContent()) || '').trim();
  } catch (_) {
    /* absent */
  }

  let rating = null;
  let reviews = null;
  try {
    const ratingNode = page.locator('div.F7nice').first();
    if (await ratingNode.count()) {
      const text = ((await ratingNode.textContent()) || '').replace(/\s+/g, ' ');
      const ratingMatch = text.match(/(\d+[.,]\d+)/);
      const reviewMatch = text.match(/\(([\d,.]+)\)/);
      if (ratingMatch) rating = parseFloat(ratingMatch[1].replace(',', '.'));
      if (reviewMatch) reviews = parseInt(reviewMatch[1].replace(/[,.]/g, ''), 10);
    }
  } catch (_) {
    /* absent */
  }

  return { name, website, address, phone, category, rating, reviews };
}

function splitAddress(address) {
  // "1234 Main St, Boise, ID 83702" -> parts
  const parts = String(address || '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  const last = parts[parts.length - 1] || '';
  const regionZip = last.match(/^([A-Z]{2})\s*([\d-]+)?$/);
  return {
    street: parts[0] || '',
    city: parts.length >= 3 ? parts[1] : '',
    region: regionZip ? regionZip[1] : '',
    postcode: regionZip && regionZip[2] ? regionZip[2] : '',
    country: '',
  };
}

async function search({ location, niche, limit = 40, headless = true }) {
  const { chromium } = requirePlaywright();
  const query = `${niche} in ${location}`;
  const target = Math.min(Number(limit) * 2, 60);

  const browser = await chromium.launch({
    headless: headless !== false && headless !== 'false',
  });
  const context = await browser.newContext({
    viewport: { width: 1400, height: 950 },
    locale: 'en-US',
  });
  const page = await context.newPage();
  const leads = [];

  try {
    await page.goto(
      `https://www.google.com/maps/search/${encodeURIComponent(query)}?hl=en`,
      { waitUntil: 'domcontentloaded', timeout: 45000 },
    );
    await dismissConsent(page);
    await page.waitForSelector('div[role="feed"]', { timeout: 25000 });
    await scrollFeed(page, target);

    const cards = page.locator('div[role="feed"] a[href*="/maps/place/"]');
    const count = Math.min(await cards.count(), target);
    log(`   maps: ${count} listings in the result feed`);

    for (let i = 0; i < count; i++) {
      try {
        await cards.nth(i).click({ timeout: 10000 });
        await page.waitForTimeout(1800);
        const detail = await readDetailPanel(page);
        if (!detail.name) continue;

        const address = splitAddress(detail.address);
        leads.push({
          id: `maps-${Buffer.from(detail.name + detail.address).toString('base64url').slice(0, 24)}`,
          name: detail.name,
          category: detail.category,
          industry: detectIndustry(niche, detail.category, detail.name),
          phone: detail.phone,
          phoneE164: toE164(detail.phone),
          email: '',
          ...address,
          formattedAddress: detail.address,
          lat: null,
          lon: null,
          website: detail.website,
          social: {},
          hours: '',
          rating: detail.rating,
          reviews: detail.reviews,
          source: 'maps',
          sourceUrl: page.url(),
          searchLocation: location,
          searchNiche: niche,
        });
        await sleep(600); // stay polite
      } catch (error) {
        log(`   ! listing ${i + 1} skipped: ${error.message.split('\n')[0]}`);
      }
    }
  } finally {
    await browser.close();
  }

  return leads;
}

module.exports = { search };
