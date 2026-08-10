#!/usr/bin/env node
/**
 * Confirm a prospect really has no website before you contact them.
 *
 * OpenStreetMap listings go stale: plenty of businesses tagged without a
 * website have one. This searches the open web for each and classifies them:
 *
 *   no-site      nothing found          -> best lead
 *   social-only  Facebook/Instagram     -> best lead, easiest pitch
 *   has-site     own domain found       -> drop it
 *
 * Usage:
 *   node scripts/verify-prospects.mjs --in ./out/prospects.json [--limit 25] [--headed]
 */

import { c, parseArgs, readJson, toCsv, writeFile, writeJson } from '../lib/io.mjs';
import { launchChromium } from '../lib/browser.mjs';

const args = parseArgs(process.argv.slice(2));
const inPath = args.in || './out/prospects.json';
const limit = Number(args.limit) || 25;
const delayMs = Number(args.delay) || 2500;

/** Sites that are directories or social profiles, not the business's own site. */
const NOT_A_WEBSITE = /(^|\.)(facebook|instagram|twitter|x|tiktok|linkedin|youtube|pinterest|yelp|yellowpages|yell|tripadvisor|google|goo|bing|duckduckgo|mapquest|foursquare|bbb|angi|angieslist|homeadvisor|thumbtack|nextdoor|opentable|doordash|ubereats|grubhub|seamless|indeed|glassdoor|manta|chamberofcommerce|cylex|hotfrog|superpages|citysearch|merchantcircle|zocdoc|healthgrades|vagaro|booksy|styleseat|square|wixsite|linktr|bizapedia|dnb|apple|amazon|wikipedia|reddit|craigslist|gumtree|trustpilot|justdial|paginegialle|pagesjaunes)\./i;
const SOCIAL = /(^|\.)(facebook|instagram|linktr)\./i;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const normalize = (text) => text.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Does this domain plausibly belong to this business? */
function looksLikeTheirs(domain, name) {
  const host = normalize(domain.replace(/^www\./, '').split('.')[0]);
  const full = normalize(name);
  if (host.length < 4) return false;
  if (full.includes(host) || host.includes(full)) return true;
  // Otherwise require the two longest words from the name to both appear.
  const words = name.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3 && !['the', 'and', 'ltd', 'llc', 'inc', 'company', 'services', 'service'].includes(w));
  const significant = words.sort((a, b) => b.length - a.length).slice(0, 2);
  return significant.length >= 2 && significant.every((w) => host.includes(w));
}

function decodeDdg(href) {
  try {
    const url = new URL(href, 'https://duckduckgo.com');
    const target = url.searchParams.get('uddg');
    return target ? new URL(decodeURIComponent(target)) : url;
  } catch {
    return null;
  }
}

async function searchOnce(page, query) {
  await page.goto(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`, {
    waitUntil: 'domcontentloaded',
    timeout: 30000,
  });
  const hrefs = await page.$$eval('a.result__a, a.result__url', (links) => links.map((a) => a.getAttribute('href')));
  const results = [];
  for (const href of hrefs) {
    const url = decodeDdg(href);
    if (url && /^https?:$/.test(url.protocol) && !/duckduckgo\.com$/.test(url.hostname)) {
      results.push(url);
    }
  }
  return results;
}

const data = readJson(inPath);
const targets = data.prospects.slice(0, limit);

console.log(c.dim(`Verifying ${targets.length} prospects (about ${Math.ceil((targets.length * (delayMs + 3000)) / 60000)} min)...\n`));

const browser = await launchChromium({ headless: !args.headed });
const context = await browser.newContext({
  userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0 Safari/537.36',
  locale: 'en-US',
});
const page = await context.newPage();

const counts = { 'no-site': 0, 'social-only': 0, 'has-site': 0, error: 0 };

for (const [i, p] of targets.entries()) {
  const query = `"${p.name}" ${[p.city, p.state].filter(Boolean).join(' ')}`.trim();
  process.stdout.write(c.dim(`[${i + 1}/${targets.length}] `) + p.name.padEnd(32).slice(0, 32) + ' ');

  try {
    const results = await searchOnce(page, query);
    const owned = results.find((u) => !NOT_A_WEBSITE.test(u.hostname) && looksLikeTheirs(u.hostname, p.name));
    const social = results.find((u) => SOCIAL.test(u.hostname) && looksLikeTheirs(u.pathname.replace(/\//g, ''), p.name));

    if (owned) {
      p.verified = 'has-site';
      p.verifiedNote = owned.hostname;
      p.score -= 100; // Sinks it below every real lead without discarding the record.
      console.log(c.red(`has-site  ${owned.hostname}`));
    } else if (social || p.social) {
      p.verified = 'social-only';
      p.verifiedNote = social ? social.hostname + social.pathname : p.social;
      p.score += 6; // Already sells online, just has nowhere to send people.
      console.log(c.yellow('social-only') + c.dim('  (strong lead)'));
    } else {
      p.verified = 'no-site';
      p.verifiedNote = results.length ? `${results.length} unrelated results` : 'no results';
      p.score += 10;
      console.log(c.green('no-site') + c.dim('     (strong lead)'));
    }
  } catch (err) {
    p.verified = 'error';
    p.verifiedNote = err.message.slice(0, 80);
    console.log(c.dim(`error: ${err.message.slice(0, 40)}`));
  }
  counts[p.verified] = (counts[p.verified] || 0) + 1;
  await sleep(delayMs + Math.random() * 1500); // Be a polite search-engine citizen.
}

await browser.close();

data.prospects.sort((a, b) => b.score - a.score);
data.verifiedAt = new Date().toISOString();
writeJson(inPath, data);
writeFile(inPath.replace(/\.json$/, '.csv'), toCsv(data.prospects));

const qualified = data.prospects.filter((p) => ['no-site', 'social-only'].includes(p.verified));
console.log(`\n${c.bold('Verified:')} ${c.green(`${counts['no-site']} no-site`)}, ${c.yellow(`${counts['social-only']} social-only`)}, ${c.red(`${counts['has-site']} already have one`)}${counts.error ? c.dim(`, ${counts.error} errors`) : ''}`);
console.log(`${c.bold(`${qualified.length} qualified leads`)} saved to ${inPath}`);
console.log(c.dim(`\nNext: node scripts/pipeline.mjs --in ${inPath} --top 5`));
