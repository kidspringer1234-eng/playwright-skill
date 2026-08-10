#!/usr/bin/env node
/**
 * Offline test suite. No network, no API keys.
 *
 *   node test.js
 *
 * Covers the logic that decides who gets contacted and what they are told:
 * website classification, scoring, dedupe, hours parsing, and the two
 * generators. Anything that would make a real HTTP request is exercised
 * through hostname-only paths.
 */

const assert = require('assert');
const os = require('os');
const path = require('path');
const fs = require('fs');

const { classifyWebsite, isQualified } = require('./lib/verify');
const { scoreLead, byScoreDesc } = require('./lib/score');
const { detectIndustry, osmFiltersFor, isHighValue } = require('./lib/categories');
const { renderSite, siteSlug } = require('./lib/site/template');
const { renderPack } = require('./lib/outreach/templates');
const { renderReport } = require('./lib/report');
const { toE164, formatPhone, slugify, toCsv } = require('./lib/util');
const { dedupe, mapPool } = require('./prospect');
const fixture = require('./lib/sources/fixture');

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (error) {
    failed++;
    console.log(`  ✗ ${name}\n      ${error.message}`);
  }
}

(async () => {
  console.log('\nutil');
  await test('toE164 normalizes US formats', () => {
    assert.strictEqual(toE164('(208) 555-0142'), '+12085550142');
    assert.strictEqual(toE164('2085550142'), '+12085550142');
    assert.strictEqual(toE164('12085550142'), '+12085550142');
    assert.strictEqual(toE164('+44 20 7946 0958'), '+442079460958');
    assert.strictEqual(toE164(''), '');
  });
  await test('formatPhone renders a US number readably', () => {
    assert.strictEqual(formatPhone('+12085550142'), '(208) 555-0142');
  });
  await test('slugify produces safe directory names', () => {
    assert.strictEqual(slugify('Redline Drain & Plumbing'), 'redline-drain-plumbing');
    assert.strictEqual(slugify(''), 'lead');
  });
  await test('toCsv escapes commas and quotes', () => {
    const csv = toCsv([{ a: 'x,y', b: 'say "hi"' }], ['a', 'b']);
    assert.ok(csv.includes('"x,y"'));
    assert.ok(csv.includes('"say ""hi"""'));
  });

  console.log('\ncategories');
  await test('detectIndustry maps niches and provider categories', () => {
    assert.strictEqual(detectIndustry('plumber'), 'plumbing');
    assert.strictEqual(detectIndustry('Emergency Drain Cleaning'), 'plumbing');
    assert.strictEqual(detectIndustry('roofing contractor'), 'roofing');
    assert.strictEqual(detectIndustry('hair salon'), 'salon_barber');
    assert.strictEqual(detectIndustry('interpretive dance studio'), 'photography'); // 'studio'
    assert.strictEqual(detectIndustry('quantum widget foundry'), 'default');
  });
  await test('unknown niches still produce an Overpass filter', () => {
    const { filters } = osmFiltersFor('mobile welding');
    assert.ok(filters.length > 0);
    assert.ok(filters[0].includes('name'));
  });
  await test('high-value industries are flagged', () => {
    assert.ok(isHighValue('roofing'));
    assert.ok(!isHighValue('photography'));
  });

  console.log('\nverify (hostname-only paths, no network)');
  await test('empty website -> none', async () => {
    const r = await classifyWebsite('');
    assert.strictEqual(r.status, 'none');
  });
  await test('facebook -> social_only', async () => {
    const r = await classifyWebsite('https://www.facebook.com/somebusiness');
    assert.strictEqual(r.status, 'social_only');
  });
  await test('instagram and linktree -> social_only', async () => {
    assert.strictEqual((await classifyWebsite('https://instagram.com/x')).status, 'social_only');
    assert.strictEqual((await classifyWebsite('https://linktr.ee/x')).status, 'social_only');
  });
  await test('yelp -> directory', async () => {
    const r = await classifyWebsite('https://www.yelp.com/biz/whatever');
    assert.strictEqual(r.status, 'directory');
  });
  await test('retired google business.site -> directory', async () => {
    const r = await classifyWebsite('https://someshop.business.site');
    assert.strictEqual(r.status, 'directory');
  });
  await test('subdomains of social hosts still match', async () => {
    const r = await classifyWebsite('https://m.facebook.com/x');
    assert.strictEqual(r.status, 'social_only');
  });
  await test('a lookalike host does NOT match', async () => {
    // notfacebook.com must not be treated as facebook.com
    const r = await classifyWebsite('https://notfacebook.com.invalid');
    assert.notStrictEqual(r.status, 'social_only');
  });
  await test('unresolvable host -> broken', async () => {
    const r = await classifyWebsite('https://this-domain-does-not-exist.invalid', { timeout: 4000 });
    assert.strictEqual(r.status, 'broken');
  });
  await test('isQualified gates live_weak behind the flag', () => {
    assert.ok(isQualified('none'));
    assert.ok(isQualified('social_only'));
    assert.ok(!isQualified('live'));
    assert.ok(!isQualified('live_weak'));
    assert.ok(isQualified('live_weak', { includeWeak: true }));
  });

  console.log('\nscore');
  await test('no website beats social-only, all else equal', () => {
    const base = { phoneE164: '+12085550142', industry: 'plumbing', street: '1 A St', city: 'Boise' };
    const a = scoreLead({ ...base, websiteStatus: 'none', websiteDetail: 'x' });
    const b = scoreLead({ ...base, websiteStatus: 'social_only', websiteDetail: 'x' });
    assert.ok(a.score > b.score, `${a.score} !> ${b.score}`);
  });
  await test('reachability and reviews raise the score', () => {
    const bare = scoreLead({ websiteStatus: 'none', websiteDetail: 'x' });
    const rich = scoreLead({
      websiteStatus: 'none',
      websiteDetail: 'x',
      phoneE164: '+12085550142',
      email: 'a@b.co',
      reviews: 90,
      rating: 4.8,
      industry: 'roofing',
      street: '1 A St',
      city: 'Boise',
    });
    assert.ok(rich.score > bare.score);
    assert.strictEqual(rich.tier, 'A');
  });
  await test('score is clamped to 0-100', () => {
    const max = scoreLead({
      websiteStatus: 'none', websiteDetail: 'x', phoneE164: '+1', email: 'a@b.co',
      social: { facebook: 'x' }, reviews: 5000, rating: 5, industry: 'roofing',
      street: '1 A St', city: 'Boise',
    });
    assert.ok(max.score <= 100 && max.score >= 0);
  });
  await test('a healthy live site scores no gap points', () => {
    const r = scoreLead({ websiteStatus: 'live', websiteDetail: 'x' });
    assert.ok(r.score < 50);
  });
  await test('byScoreDesc sorts best first', () => {
    const sorted = [{ score: 10 }, { score: 90 }, { score: 50 }].sort(byScoreDesc);
    assert.deepStrictEqual(sorted.map((l) => l.score), [90, 50, 10]);
  });

  console.log('\nprospect helpers');
  await test('dedupe merges on phone number', () => {
    const out = dedupe([
      { name: 'A', phoneE164: '+1208', street: 's' },
      { name: 'A Duplicate', phoneE164: '+1208', street: 't' },
      { name: 'B', phoneE164: '+1209', street: 'u' },
    ]);
    assert.strictEqual(out.length, 2);
  });
  await test('dedupe falls back to name+street when phone is missing', () => {
    const out = dedupe([
      { name: 'Corner Cafe', phoneE164: '', street: '1 Main St' },
      { name: 'Corner Cafe', phoneE164: '', street: '1 Main St' },
      { name: 'Corner Cafe', phoneE164: '', street: '2 Other Rd' },
    ]);
    assert.strictEqual(out.length, 2);
  });
  await test('mapPool preserves input order', async () => {
    const out = await mapPool([1, 2, 3, 4, 5], 2, async (n) => n * 2);
    assert.deepStrictEqual(out, [2, 4, 6, 8, 10]);
  });

  console.log('\nsite generator');
  const lead = {
    id: 'test-1',
    name: 'Redline Drain & Plumbing',
    category: 'plumber',
    industry: 'plumbing',
    phone: '(208) 555-0142',
    phoneE164: '+12085550142',
    email: '',
    street: '1420 W Bannock St',
    city: 'Boise',
    region: 'ID',
    postcode: '83702',
    country: 'US',
    hours: 'Mo-Fr 07:00-18:00; Sa 08:00-14:00',
    rating: 4.8,
    reviews: 96,
    websiteStatus: 'none',
    websiteDetail: 'No website on the listing',
    score: 88,
    tier: 'A',
    source: 'fixture',
  };

  await test('renders a complete HTML document', () => {
    const html = renderSite(lead);
    assert.ok(html.startsWith('<!doctype html>'));
    assert.ok(html.includes('</html>'));
    assert.ok(html.includes('viewport'));
  });
  await test('business name and phone appear and are click-to-call', () => {
    const html = renderSite(lead);
    assert.ok(html.includes('Redline Drain &amp; Plumbing'));
    assert.ok(html.includes('tel:+12085550142'));
  });
  await test('escapes HTML in the business name', () => {
    const html = renderSite({ ...lead, name: '<script>alert(1)</script> Plumbing' });
    assert.ok(!html.includes('<script>alert(1)</script>'));
    assert.ok(html.includes('&lt;script&gt;'));
  });
  await test('emits valid LocalBusiness JSON-LD', () => {
    const html = renderSite(lead);
    const match = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    assert.ok(match, 'no JSON-LD block');
    const data = JSON.parse(match[1]);
    assert.strictEqual(data['@type'], 'LocalBusiness');
    assert.strictEqual(data.telephone, '+12085550142');
    assert.strictEqual(data.aggregateRating.ratingValue, 4.8);
  });
  await test('omits aggregateRating when there is no real rating', () => {
    const html = renderSite({ ...lead, rating: null, reviews: null });
    const data = JSON.parse(html.match(/ld\+json">([\s\S]*?)<\/script>/)[1]);
    assert.ok(!data.aggregateRating);
    assert.ok(!html.includes('What customers say'), 'review section should be omitted');
  });
  await test('never fabricates testimonials', () => {
    const html = renderSite(lead);
    // The reviews section must show the real number and a placeholder, not quotes.
    assert.ok(html.includes('96'));
    assert.ok(html.includes('paste 2-3 real customer reviews'));
  });
  await test('OSM-style hours parse into day and time', () => {
    const html = renderSite(lead);
    assert.ok(html.includes('<span>Mo-Fr</span><span>07:00-18:00</span>'), 'OSM hours mis-parsed');
    assert.ok(html.includes('<span>Sa</span><span>08:00-14:00</span>'));
  });
  await test('Places-style hours parse into day and time', () => {
    const html = renderSite({ ...lead, hours: 'Monday: 9:00 AM – 5:00 PM; Tuesday: Closed' });
    assert.ok(html.includes('<span>Monday</span><span>9:00 AM – 5:00 PM</span>'), 'Places hours mis-parsed');
    assert.ok(html.includes('<span>Tuesday</span><span>Closed</span>'));
  });
  await test('missing hours becomes a placeholder, not a blank', () => {
    const html = renderSite({ ...lead, hours: '' });
    assert.ok(html.includes('add your opening hours'));
  });
  await test('is fully self-contained (no external requests)', () => {
    const html = renderSite(lead);
    const externals = [...html.matchAll(/(?:src|href)="(https?:\/\/[^"]+)"/g)]
      .map((m) => m[1])
      // Links a visitor clicks are fine; what matters is nothing is *loaded*.
      .filter((u) => !u.startsWith('https://www.google.com/maps'));
    assert.deepStrictEqual(externals, [], `external resources: ${externals.join(', ')}`);
    assert.ok(!/<link[^>]+stylesheet/.test(html), 'external stylesheet');
    assert.ok(!/<script[^>]+src=/.test(html), 'external script');
  });
  await test('each industry produces a distinct themed site', () => {
    const a = renderSite({ ...lead, industry: 'roofing' });
    const b = renderSite({ ...lead, industry: 'dentist' });
    assert.notStrictEqual(a, b);
    assert.ok(a.includes('Roof replacement'));
    assert.ok(b.includes('Cleanings &amp; exams'));
  });
  await test('unknown industry falls back to the default theme', () => {
    const html = renderSite({ ...lead, industry: 'nonexistent' });
    assert.ok(html.includes('Free estimates'));
  });
  await test('siteSlug is stable and filesystem-safe', () => {
    assert.strictEqual(siteSlug(lead), 'redline-drain-plumbing-boise');
  });

  console.log('\noutreach generator');
  await test('pack includes every channel', () => {
    const md = renderPack(lead, { price: 500, yourName: 'Sam', yourPhone: '555' });
    for (const section of ['Email — version A', 'Email — version B', 'SMS', 'Voicemail', 'Follow-up 1', 'Objections']) {
      assert.ok(md.includes(section), `missing: ${section}`);
    }
  });
  await test('pitch matches the verified finding', () => {
    const social = renderPack({ ...lead, websiteStatus: 'social_only' }, {});
    assert.ok(social.includes('social media'), 'social lead should get the social opener');
    const broken = renderPack({ ...lead, websiteStatus: 'broken' }, {});
    assert.ok(broken.includes("wouldn't load"), 'broken lead should get the broken opener');
  });
  await test('price is respected everywhere', () => {
    const md = renderPack(lead, { price: 750 });
    assert.ok(md.includes('$750'));
    assert.ok(!md.includes('$500'));
  });
  await test('SMS includes an opt-out', () => {
    const md = renderPack(lead, {});
    assert.ok(/STOP/i.test(md));
  });
  await test('pack carries the verify-before-you-send checklist', () => {
    const md = renderPack(lead, {});
    assert.ok(md.includes('do-not-call'));
    assert.ok(md.includes('Confirm they really don'));
  });

  console.log('\nreport');
  await test('renders a dashboard row per lead', () => {
    const html = renderReport([lead, { ...lead, id: 'x2', name: 'Second Co' }], {
      location: 'Boise, ID', niche: 'plumber', price: 500,
    });
    assert.ok(html.includes('Redline Drain &amp; Plumbing'));
    assert.ok(html.includes('Second Co'));
    assert.ok(html.includes('$1,000'));
  });

  console.log('\nfixture source + end-to-end');
  await test('fixture source returns usable leads', async () => {
    const leads = await fixture.search({});
    assert.ok(leads.length >= 5);
    assert.ok(leads.every((l) => l.name && l.phoneE164));
  });
  await test('full offline pipeline produces sites and packs', async () => {
    const { prospect } = require('./prospect');
    const { buildSites } = require('./build');
    const { buildPacks } = require('./outreach');
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prospector-test-'));

    const { qualified, scanned } = await prospect({
      location: 'Boise, ID', niche: 'plumber', source: 'fixture', limit: 10,
    });
    assert.ok(qualified.length > 0, 'no qualified leads');
    assert.strictEqual(scanned, 8);
    assert.ok(qualified.every((l) => l.score > 0 && l.tier));

    const built = buildSites(qualified.slice(0, 2), { outDir });
    assert.strictEqual(built.length, 2);
    for (const b of built) {
      const file = path.join(outDir, 'sites', b.slug, 'index.html');
      assert.ok(fs.existsSync(file), `missing ${file}`);
      assert.ok(fs.existsSync(path.join(outDir, 'sites', b.slug, 'README.md')));
      assert.ok(fs.readFileSync(file, 'utf8').includes(b.name.split(' ')[0]));
    }

    const packs = buildPacks(built, { outDir, price: 500 });
    assert.strictEqual(packs.length, 2);
    for (const p of packs) {
      assert.ok(fs.existsSync(path.join(outDir, 'outreach', `${p.slug}.md`)));
    }
    fs.rmSync(outDir, { recursive: true, force: true });
  });

  console.log(`\n${failed === 0 ? '✅' : '❌'} ${passed} passed, ${failed} failed\n`);
  process.exit(failed === 0 ? 0 : 1);
})();
