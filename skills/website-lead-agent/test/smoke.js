#!/usr/bin/env node
'use strict';

/**
 * Offline smoke tests. Everything here runs without network access so the
 * filtering, scoring, rendering and outreach logic can be checked in CI.
 */

const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { buildLeads, formatPhone, telHref, slugify } = require('../lib/leads');
const { parseOpeningHours } = require('../lib/hours');
const { resolvePack, categoryLabel } = require('../lib/categories');
const { renderSite } = require('../lib/site');
const { buildOutreach } = require('../lib/outreach');
const { hostMatchesName, extractResultUrls, isDirectory } = require('../lib/verify');
const { buildQuery, hasWebsiteTag } = require('../lib/sources/overpass');
const store = require('../lib/store');
const { parseArgs } = require('../bin/agent');

const fixture = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'overpass-sample.json'), 'utf8'),
);

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  [32m✓[0m ${name}`);
  } catch (err) {
    failed++;
    console.log(`  [31m✗[0m ${name}\n      ${err.message}`);
  }
}

console.log('\nphone + slug helpers');
test('formats 10-digit US numbers', () => {
  assert.strictEqual(formatPhone('2175550143'), '(217) 555-0143');
  assert.strictEqual(formatPhone('+1-217-555-0134'), '(217) 555-0134');
  assert.strictEqual(formatPhone('217.555.0122'), '(217) 555-0122');
});
test('builds tel: hrefs', () => {
  assert.strictEqual(telHref('(217) 555-0198'), '+12175550198');
  assert.strictEqual(telHref('+44 20 7946 0000'), '+442079460000');
});
test('keeps non-NANP numbers intact', () => {
  assert.strictEqual(formatPhone('+44 20 7946 0000'), '+44 20 7946 0000');
});
test('slugifies business names', () => {
  assert.strictEqual(slugify("Marisol's Hair Studio"), 'marisol-s-hair-studio');
  assert.strictEqual(slugify('Halverson Auto & Tire'), 'halverson-auto-and-tire');
});

console.log('\nopening hours');
test('parses a multi-rule schedule', () => {
  const parsed = parseOpeningHours('Mo-Fr 07:00-17:00; Sa 08:00-12:00; Su off');
  assert.strictEqual(parsed.parsed, true);
  assert.strictEqual(parsed.rows.length, 3);
  assert.deepStrictEqual(parsed.rows[0], { days: 'Mon – Fri', time: '7 AM – 5 PM' });
  assert.strictEqual(parsed.rows[2].time, 'Closed');
});
test('handles 24/7', () => {
  assert.strictEqual(parseOpeningHours('24/7').rows[0].time, 'Open 24 hours');
});
test('falls back rather than guessing on exotic syntax', () => {
  const parsed = parseOpeningHours('Mo-Fr 09:00-17:00 open "by appointment"');
  assert.strictEqual(parsed.parsed, false);
  assert.strictEqual(parsed.rows.length, 0);
});
test('tolerates a missing value', () => {
  assert.deepStrictEqual(parseOpeningHours(undefined), { rows: [], raw: '', parsed: false });
});

console.log('\ncategory resolution');
test('maps craft and amenity tags to packs', () => {
  assert.strictEqual(resolvePack({ craft: 'plumber' }).key, 'trades');
  assert.strictEqual(resolvePack({ amenity: 'dentist' }).key, 'dental');
  assert.strictEqual(resolvePack({ shop: 'hairdresser' }).key, 'salon');
});
test('unknown shop values fall back to retail, everything else to general', () => {
  assert.strictEqual(resolvePack({ shop: 'kite_repair' }).key, 'retail');
  assert.strictEqual(resolvePack({ tourism: 'museum' }).key, 'general');
});
test('labels the raw category', () => {
  assert.strictEqual(categoryLabel({ shop: 'car_repair' }), 'Car Repair');
});

console.log('\nlead filtering + scoring');
const leads = buildLeads(fixture.elements, { center: fixture.center, area: fixture.area });

test('drops chains, existing sites, unnamed and disused records', () => {
  const names = leads.map((l) => l.name);
  assert.ok(!names.includes('Northgate Coffee Roasters'), 'kept a business with a website');
  assert.ok(!names.includes('QuickLube Express'), 'kept a chain');
  assert.ok(!names.includes('Anderson Shoe Repair'), 'kept a disused record');
  assert.strictEqual(leads.length, 10);
});
test('detects website tags in every spelling', () => {
  assert.ok(hasWebsiteTag({ website: 'https://x.example' }));
  assert.ok(hasWebsiteTag({ 'contact:website': 'https://x.example' }));
  assert.ok(!hasWebsiteTag({ website: '   ' }));
  assert.ok(!hasWebsiteTag({ phone: '555' }));
});
test('ranks a reachable high-ticket trade above an unreachable stale record', () => {
  const plumber = leads.find((l) => l.name.startsWith('Delgado'));
  const stale = leads.find((l) => l.name === 'Old Line Upholstery');
  assert.ok(plumber.score > stale.score + 40, `${plumber.score} vs ${stale.score}`);
  assert.ok(stale.scoreReasons.some((r) => /stale/.test(r)));
});
test('scores stay inside 0-100 and sort descending', () => {
  for (const lead of leads) {
    assert.ok(lead.score >= 0 && lead.score <= 100, `${lead.name}: ${lead.score}`);
  }
  const scores = leads.map((l) => l.score);
  assert.deepStrictEqual(scores, [...scores].sort((a, b) => b - a));
});
test('carries contact details through normalization', () => {
  const vet = leads.find((l) => l.name.startsWith('Willow Creek'));
  assert.strictEqual(vet.phone, '(217) 555-0155');
  assert.strictEqual(vet.phoneHref, '+12175550155');
  assert.strictEqual(vet.address.full, '512 Lincoln Avenue, Rivermont, IL');
  assert.strictEqual(vet.packKey, 'pet');
  assert.ok(vet.distanceMeters > 0);
});

console.log('\noverpass query');
test('builds a bounded query with meta output', () => {
  const query = buildQuery({ lat: 39.78, lon: -89.65, radiusMeters: 5000 });
  assert.ok(query.includes('(around:5000,39.78,-89.65)'));
  assert.ok(query.includes('out meta center;'));
  assert.ok(query.includes('[out:json][timeout:90]'));
});

console.log('\nverification heuristics');
test('recognises a business’s own domain', () => {
  assert.ok(hostMatchesName('delgadoplumbing.com', 'Delgado & Sons Plumbing'));
  assert.ok(hostMatchesName('copperkettlebakery.com', 'The Copper Kettle Bakery'));
  assert.ok(!hostMatchesName('springfieldnews.com', 'Delgado & Sons Plumbing'));
});
test('classifies directory hosts', () => {
  assert.ok(isDirectory('yelp.com'));
  assert.ok(isDirectory('m.facebook.com'));
  assert.ok(!isDirectory('delgadoplumbing.com'));
});
test('unwraps DuckDuckGo redirect links', () => {
  const html =
    '<a href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fdelgadoplumbing.com%2F&rut=x">x</a>' +
    '<a href="https://yelp.com/biz/delgado">y</a>';
  const urls = extractResultUrls(html);
  assert.ok(urls.includes('https://delgadoplumbing.com/'));
  assert.ok(urls.some((u) => u.includes('yelp.com')));
});

console.log('\nsite generation');
const salon = leads.find((l) => l.name.startsWith("Marisol"));
const html = renderSite(salon, { agency: 'Doe Web Studio' });

test('produces a complete standalone document', () => {
  assert.ok(html.startsWith('<!doctype html>'));
  assert.ok(html.includes('</html>'));
});
test('makes no external requests', () => {
  const external = html.match(/(?:src|href)="https?:\/\/[^"]+"/g) || [];
  const offenders = external.filter(
    (ref) => !/openstreetmap\.org|google\.com\/maps|schema\.org/.test(ref),
  );
  assert.deepStrictEqual(offenders, [], `external refs: ${offenders.join(', ')}`);
  assert.ok(!/<script\s+src=/.test(html), 'no remote scripts');
});
test('carries the real contact details and a tap-to-call link', () => {
  assert.ok(html.includes('(217) 555-0177'));
  assert.ok(html.includes('href="tel:+12175550177"'));
  assert.ok(html.includes('22 South Grand Avenue'));
});
test('emits valid LocalBusiness structured data', () => {
  const json = html.match(/<script type="application\/ld\+json">\s*([\s\S]*?)\s*<\/script>/);
  assert.ok(json, 'no JSON-LD block');
  const data = JSON.parse(json[1]);
  assert.strictEqual(data['@type'], 'LocalBusiness');
  assert.strictEqual(data.name, "Marisol's Hair Studio");
  assert.strictEqual(data.telephone, '+12175550177');
  assert.ok(Array.isArray(data.openingHours));
});
test('escapes the business name everywhere it appears', () => {
  const injected = {
    ...salon,
    name: 'Tom & "Jerry" <script>alert(1)</script>',
  };
  const out = renderSite(injected);
  assert.ok(!out.includes('<script>alert(1)</script>'));
  assert.ok(out.includes('&lt;script&gt;'));
});
test('flags the draft for review and never fabricates reviews', () => {
  assert.ok(html.includes('TODO (owner)'));
  assert.ok(/Do not use placeholder reviews/.test(html));
  assert.ok(!/testimonial/i.test(html.replace(/<!--[\s\S]*?-->/g, '')));
});
test('renders a phone-only fallback when there is no number', () => {
  const noPhone = leads.find((l) => !l.phone);
  const out = renderSite(noPhone);
  assert.ok(out.includes('Contact us'));
  assert.ok(!out.includes('href="tel:null"'));
});

console.log('\noutreach');
const seller = {
  name: 'Jane Doe',
  business: 'Doe Web Studio',
  phone: '(217) 555-0300',
  email: 'jane@doeweb.example',
  address: '12 Oak St, Rivermont, IL 62704',
  price: 500,
};
const pack = buildOutreach(salon, seller, { previewUrl: 'https://preview.example/marisol' });

test('addresses the owner by name when the business name reveals it', () => {
  assert.ok(pack.email.body.startsWith('Hi Marisol,'));
});
test('includes the price, the preview link and the seller details', () => {
  assert.ok(pack.email.body.includes('$500'));
  assert.ok(pack.email.body.includes('https://preview.example/marisol'));
  assert.ok(pack.email.body.includes('(217) 555-0300'));
});
test('carries a physical address and an opt-out in every email draft', () => {
  for (const body of [pack.email.body, pack.followUp.body]) {
    assert.ok(body.includes('12 Oak St, Rivermont, IL 62704'), 'missing postal address');
    assert.ok(/no thanks/i.test(body), 'missing opt-out');
  }
});
test('marks the SMS draft as consent-gated', () => {
  assert.ok(/TCPA/.test(pack.sms.note));
  assert.ok(/STOP/.test(pack.sms.body));
});
test('gives a call script with objection handling', () => {
  assert.ok(pack.call.voicemail.includes('(217) 555-0300'));
  assert.ok(pack.call.objections.length >= 5);
});
test('renders a proposal document', () => {
  assert.ok(pack.proposalHtml.includes('$500'));
  assert.ok(pack.proposalHtml.includes("Marisol&#39;s Hair Studio"));
  assert.ok(pack.proposalHtml.includes('you own the site and the domain'));
});

console.log('\npersistence + CLI');
test('round-trips the pipeline through disk', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lead-agent-'));
  store.save(dir, leads, { location: 'Rivermont, IL', price: 500 });
  const state = store.load(dir);
  assert.strictEqual(state.leads.length, leads.length);
  assert.strictEqual(state.location, 'Rivermont, IL');

  const dashboard = store.writeDashboard(dir, leads, state);
  assert.ok(fs.readFileSync(dashboard, 'utf8').includes('Lead pipeline'));
  fs.rmSync(dir, { recursive: true, force: true });
});
test('escapes CSV cells containing commas and quotes', () => {
  const csv = store.toCsv([
    { ...leads[0], name: 'Smith, "Bob" & Co', address: { full: 'a, b' } },
  ]);
  assert.ok(csv.includes('"Smith, ""Bob"" & Co"'));
  assert.ok(csv.split('\n')[0].startsWith('name,category,phone'));
});
test('parses CLI flags in every supported form', () => {
  const args = parseArgs([
    'run', '--location', 'Boise, ID', '--radius=8000', '--no-shots', '--seller-name', 'Jane',
  ]);
  assert.strictEqual(args._[0], 'run');
  assert.strictEqual(args.location, 'Boise, ID');
  assert.strictEqual(args.radius, '8000');
  assert.strictEqual(args.noShots, true);
  assert.strictEqual(args.sellerName, 'Jane');
});

console.log(
  `\n${failed === 0 ? '[32m' : '[31m'}${passed} passed, ${failed} failed[0m\n`,
);
process.exitCode = failed === 0 ? 0 : 1;
