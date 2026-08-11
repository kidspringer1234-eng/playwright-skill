#!/usr/bin/env node
/**
 * Offline smoke test — no network required.
 * Exercises category resolution, prospect scoring, site generation and the
 * outreach pack, and asserts the generated HTML is complete and self-contained.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const { resolveCategories, CATEGORIES } = require('../lib/categories');
const { toProspect, score, buildProspects, isRealWebsite } = require('../lib/prospect');
const { buildSite, parseHours, slugify } = require('../lib/site');
const { outreachPack } = require('../lib/outreach');
const { guessDomains, pageMatchesBusiness } = require('../lib/verify');

let passed = 0;
function check(name, fn) {
  try {
    fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (e) {
    console.error(`  ✗ ${name}\n      ${e.message}`);
    process.exitCode = 1;
  }
}

console.log('\ncategories');
check('presets expand to real categories', () => {
  const keys = resolveCategories('home_services,dentist');
  assert.ok(keys.includes('plumber') && keys.includes('dentist'));
  keys.forEach((k) => assert.ok(CATEGORIES[k], `${k} missing from CATEGORIES`));
});
check('unknown category throws', () => {
  assert.throws(() => resolveCategories('unicorn-wrangler'));
});
check('every category has a copy group', () => {
  const { GROUP_OF, SERVICES } = require('../lib/copy');
  for (const k of Object.keys(CATEGORIES)) {
    assert.ok(GROUP_OF[k], `no copy group for ${k}`);
    assert.ok(SERVICES[k], `no services for ${k}`);
  }
});

console.log('\nwebsite detection');
check('directory profiles are not websites', () => {
  assert.equal(isRealWebsite('https://facebook.com/joesplumbing'), false);
  assert.equal(isRealWebsite('https://www.yelp.com/biz/joes'), false);
  assert.equal(isRealWebsite('https://joes.business.site'), false);
  assert.equal(isRealWebsite('https://order.toasttab.com/x'), false);
});
check('real domains are websites', () => {
  assert.equal(isRealWebsite('https://joesplumbing.com'), true);
  assert.equal(isRealWebsite('www.joes-plumbing.co.uk'), true);
});

console.log('\nprospect building');
const osmElements = [
  {
    type: 'node', id: 1,
    tags: { name: 'Ace Plumbing', craft: 'plumber', phone: '555-0100', 'addr:city': 'Austin', 'addr:street': 'Main St', 'addr:housenumber': '12' },
    lat: 30.27, lon: -97.74,
  },
  { type: 'node', id: 2, tags: { name: 'Has A Site Ltd', craft: 'plumber', website: 'https://hasasite.com', phone: '555-0101' }, lat: 30.27, lon: -97.74 },
  { type: 'node', id: 3, tags: { name: 'Facebook Only Salon', shop: 'hairdresser', website: 'https://facebook.com/fbonly' }, lat: 30.27, lon: -97.74 },
  { type: 'node', id: 4, tags: { name: 'Unreachable Cafe', amenity: 'cafe' }, lat: 30.27, lon: -97.74 },
  { type: 'node', id: 5, tags: { craft: 'plumber', phone: '555-0102' }, lat: 30.27, lon: -97.74 },
];

check('a facebook-only "website" tag is treated as no website', () => {
  const p = toProspect(osmElements[2], { lat: 30.27, lon: -97.74 });
  assert.equal(p.website, null);
  assert.equal(p.social.facebook, 'https://facebook.com/fbonly');
});
check('unnamed elements are dropped', () => {
  assert.equal(toProspect(osmElements[4], null), null);
});
check('buildProspects filters correctly', () => {
  const { prospects, stats } = buildProspects(osmElements, { lat: 30.27, lon: -97.74 });
  const names = prospects.map((p) => p.name);
  assert.ok(names.includes('Ace Plumbing'), 'kept the good lead');
  assert.ok(!names.includes('Has A Site Ltd'), 'dropped the one with a site');
  assert.ok(names.includes('Facebook Only Salon'), 'kept the facebook-only lead');
  assert.ok(!names.includes('Unreachable Cafe'), 'dropped the uncontactable lead');
  assert.equal(stats.businessesFound, 4);
  assert.equal(stats.withWebsite, 1);
});
check('scores are bounded and ordered sensibly', () => {
  const { prospects } = buildProspects(osmElements, { lat: 30.27, lon: -97.74 });
  prospects.forEach((p) => {
    assert.ok(p.score >= 0 && p.score <= 100, `${p.name} scored ${p.score}`);
    assert.ok(p.scoreReasons.length > 0);
  });
  for (let i = 1; i < prospects.length; i++) assert.ok(prospects[i - 1].score >= prospects[i].score);
});
check('a confirmed website collapses the score', () => {
  const p = toProspect(osmElements[0], null);
  p.verification = { checked: true, hasWebsite: true, evidence: [] };
  score(p);
  assert.ok(p.score <= 10, `expected <=10, got ${p.score}`);
});

console.log('\nhours parsing');
check('OSM opening_hours becomes readable rows', () => {
  const rows = parseHours('Mo-Fr 07:00-18:00; Sa 08:00-14:00; Su off');
  assert.equal(rows.length, 3);
  assert.equal(rows[0].days, 'Monday – Friday');
  assert.equal(rows[2].time, 'Closed');
  assert.deepEqual(parseHours('24/7'), [{ days: 'Every day', time: 'Open 24 hours' }]);
  assert.deepEqual(parseHours(null), []);
});

console.log('\nsite generation');
const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, '../fixtures/sample-prospects.json'), 'utf8'));

check('builds a site for every fixture prospect', () => {
  for (const p of fixture.prospects) {
    const site = buildSite(p, { agency: { name: 'Test Agency', phone: '555-0000' } });
    assert.ok(site.html.length > 8000, `${p.name}: suspiciously small (${site.html.length})`);
    assert.ok(site.slug && /^[a-z0-9-]+$/.test(site.slug), `bad slug: ${site.slug}`);
  }
});
check('builds a site for EVERY category without crashing', () => {
  for (const key of Object.keys(CATEGORIES)) {
    const p = { ...fixture.prospects[0], category: key, categoryLabel: CATEGORIES[key].label };
    const site = buildSite(p);
    assert.ok(site.html.includes('</html>'), `${key} produced truncated html`);
  }
});
check('handles a bare-minimum prospect (no address, hours, email)', () => {
  const bare = {
    id: 'node/1', name: 'Bare Bones Co', category: 'plumber', categoryLabel: 'Plumber',
    phone: null, email: null, website: null, listedLinks: [], social: {},
    address: {}, hours: null, lat: null, lon: null,
    osmUrl: 'https://osm.example/1', mapsUrl: null,
    verification: { checked: false, hasWebsite: null, evidence: [] },
  };
  const site = buildSite(bare);
  assert.ok(site.html.includes('</html>'));
  assert.ok(!site.html.includes('undefined'), 'leaked an undefined into the page');
  assert.ok(!site.html.includes('null,'), 'leaked a null into the page');
});
check('html is self-contained (no external requests except the opt-in map)', () => {
  const site = buildSite(fixture.prospects[0]);
  const externals = [...site.html.matchAll(/(?:src|href)="(https?:\/\/[^"]+)"/g)].map((m) => m[1]);
  const disallowed = externals.filter((u) => !/openstreetmap\.org|google\.com\/maps|facebook\.com|instagram\.com/.test(u));
  assert.deepEqual(disallowed, [], `unexpected external assets: ${disallowed.join(', ')}`);
});
check('escapes hostile business names', () => {
  const evil = { ...fixture.prospects[0], name: '<script>alert(1)</script> & "Sons"' };
  const site = buildSite(evil);
  assert.ok(!site.html.includes('<script>alert(1)</script>'), 'XSS injected into page');
  assert.ok(site.html.includes('&lt;script&gt;'), 'name not escaped');
});
check('includes SEO essentials and LocalBusiness schema', () => {
  const site = buildSite(fixture.prospects[0]);
  assert.ok(/<title>.+<\/title>/.test(site.html));
  assert.ok(site.html.includes('name="description"'));
  assert.ok(site.html.includes('og:title'));
  const ld = site.html.match(/<script type="application\/ld\+json">(.+?)<\/script>/s)[1];
  const parsed = JSON.parse(ld);
  assert.equal(parsed['@type'], 'LocalBusiness');
  assert.equal(parsed.name, 'Rivera & Sons Plumbing');
  assert.equal(parsed.telephone, '+1 555-0142');
  assert.equal(parsed.address.postalCode, '78701');
});
check('phone becomes a tel: link and a sticky mobile call bar', () => {
  const site = buildSite(fixture.prospects[0]);
  assert.ok(site.html.includes('href="tel:+15550142"'));
  assert.ok(site.html.includes('class="callbar"'));
});
check('preview banner present by default, gone with --production', () => {
  const draft = buildSite(fixture.prospects[0], { agency: { name: 'Test Agency' } });
  assert.ok(draft.html.includes('Unofficial preview'));
  assert.ok(draft.html.includes('not affiliated with or endorsed by them'));
  const live = buildSite(fixture.prospects[0], { production: true });
  assert.ok(!live.html.includes('Unofficial preview'));
});
check('slugify is filesystem-safe', () => {
  assert.equal(slugify('Rivera & Sons Plumbing'), 'rivera-sons-plumbing');
  assert.equal(slugify('  ../../etc/passwd  '), 'etc-passwd');
});

console.log('\noutreach');
check('outreach pack is complete and priced', () => {
  const pack = outreachPack(fixture.prospects[0], {
    price: 500,
    agency: { name: 'Acme Web', person: 'Sam', phone: '555-0000', email: 's@acme.test', address: '1 Test St' },
    previewUrl: 'https://preview.test/rivera',
  });
  for (const k of ['email', 'followUp', 'callScript', 'sms', 'proposal']) {
    assert.ok(pack[k] && pack[k].length > 100, `${k} too short`);
  }
  assert.ok(pack.email.includes('$500'));
  assert.ok(pack.email.includes('https://preview.test/rivera'));
  assert.ok(pack.email.includes('unsubscribe'), 'commercial email needs an opt-out');
  assert.ok(pack.email.includes('1 Test St'), 'commercial email needs a physical address');
  assert.ok(pack.sms.includes('STOP'), 'sms needs an opt-out');
  assert.ok(pack.proposal.includes('$250'), 'deposit split should be computed');
});
check('missing agency details surface as placeholders, not blanks', () => {
  const pack = outreachPack(fixture.prospects[1], {});
  assert.ok(pack.email.includes('[YOUR NAME]'));
  assert.ok(!pack.email.includes('undefined'));
});

console.log('\nverification helpers');
check('guesses plausible domains', () => {
  const domains = guessDomains(fixture.prospects[0]);
  assert.ok(domains.includes('riverasonsplumbing.com'));
  assert.ok(domains.includes('rivera-sons-plumbing.com'));
});
check('matches a page by phone or name', () => {
  assert.equal(pageMatchesBusiness('call us on 555-0142 today', fixture.prospects[0]), 'phone match');
  assert.equal(pageMatchesBusiness('Welcome to Rivera and Sons Plumbing', fixture.prospects[0]), 'name match');
  assert.equal(pageMatchesBusiness('a totally unrelated page', fixture.prospects[0]), null);
});

console.log(`\n${process.exitCode ? '❌ FAILURES' : `✅ ${passed} checks passed`}\n`);
