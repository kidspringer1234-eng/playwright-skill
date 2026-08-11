#!/usr/bin/env node
/**
 * website-prospector CLI
 *
 *   node bin/prospect.js find     --location "Austin, TX" --category home_services
 *   node bin/prospect.js verify   --in out/prospects.json
 *   node bin/prospect.js build    --in out/prospects.json --top 5 --shots
 *   node bin/prospect.js outreach --in out/prospects.json --top 5
 *   node bin/prospect.js run      --location "Austin, TX" --category plumber --top 3
 */

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const { resolveCategories, CATEGORIES, PRESETS } = require('../lib/categories');
const { geocode } = require('../lib/geo');
const { buildQuery, runQuery } = require('../lib/overpass');
const { buildProspects, score } = require('../lib/prospect');
const { buildSite } = require('../lib/site');
const { outreachPack } = require('../lib/outreach');

// ---------------------------------------------------------------- arg parsing

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) out[key] = true;
      else { out[key] = next; i++; }
    } else out._.push(a);
  }
  return out;
}

const OUT = (args) => path.resolve(args.out || 'out');
const ensureDir = (d) => fs.mkdirSync(d, { recursive: true });

function loadProspects(args) {
  const file = path.resolve(args.in || path.join(OUT(args), 'prospects.json'));
  if (!fs.existsSync(file)) throw new Error(`No prospect file at ${file}. Run "find" first.`);
  return { file, data: JSON.parse(fs.readFileSync(file, 'utf8')) };
}

function agencyFromEnv(args) {
  return {
    name: args['agency-name'] || process.env.AGENCY_NAME,
    person: args['agency-person'] || process.env.AGENCY_PERSON,
    phone: args['agency-phone'] || process.env.AGENCY_PHONE,
    email: args['agency-email'] || process.env.AGENCY_EMAIL,
    address: args['agency-address'] || process.env.AGENCY_ADDRESS,
    site: args['agency-site'] || process.env.AGENCY_SITE,
  };
}

const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

function writeCsv(prospects, file) {
  const cols = [
    'score', 'name', 'categoryLabel', 'phone', 'email', 'facebook',
    'street', 'city', 'state', 'postcode', 'hours', 'distanceKm',
    'verified', 'hasWebsite', 'osmUrl', 'mapsUrl',
  ];
  const rows = prospects.map((p) =>
    [
      p.score, p.name, p.categoryLabel, p.phone, p.email, p.social.facebook,
      p.address.street, p.address.city, p.address.state, p.address.postcode,
      p.hours, p.distanceKm, p.verification.checked, p.verification.hasWebsite,
      p.osmUrl, p.mapsUrl,
    ].map(csvCell).join(',')
  );
  fs.writeFileSync(file, [cols.join(','), ...rows].join('\n'));
}

// ---------------------------------------------------------------- commands

async function cmdFind(args) {
  const location = args.location || args.l;
  if (!location) throw new Error('--location is required, e.g. --location "Austin, TX"');
  const categories = resolveCategories(args.category || args.c || 'best_bets');
  const radiusKm = Number(args.radius || 15);
  const limit = Number(args.limit || 200);

  console.error(`\n📍 Geocoding "${location}"...`);
  const place = await geocode(location);
  console.error(`   ${place.name}`);
  console.error(`   ${place.lat.toFixed(4)}, ${place.lon.toFixed(4)} · ${radiusKm}km radius`);
  console.error(`\n🔎 Searching OpenStreetMap for ${categories.length} categor${categories.length === 1 ? 'y' : 'ies'}...`);

  const query = buildQuery(categories, { lat: place.lat, lon: place.lon, radiusKm });
  const elements = await runQuery(query);
  console.error(`   ${elements.length} raw listings returned`);

  const { prospects, stats } = buildProspects(elements, place);
  const top = prospects.slice(0, limit);

  const dir = OUT(args);
  ensureDir(dir);
  const payload = {
    generatedAt: new Date().toISOString(),
    location: { query: location, ...place },
    radiusKm,
    categories,
    stats,
    prospects: top,
  };
  fs.writeFileSync(path.join(dir, 'prospects.json'), JSON.stringify(payload, null, 2));
  writeCsv(top, path.join(dir, 'prospects.csv'));

  console.error(`\n📊 ${stats.businessesFound} businesses · ${stats.withoutWebsite} with no website (${stats.pctWithoutWebsite}%)`);
  console.error(`   ${stats.contactableProspects} of those are contactable\n`);
  console.error(`🏆 Top prospects:`);
  for (const p of top.slice(0, 15)) {
    console.error(
      `   ${String(p.score).padStart(3)}  ${p.name.slice(0, 38).padEnd(38)} ${p.categoryLabel.padEnd(22)} ${p.phone || '(no phone)'}`
    );
  }
  console.error(`\n💾 ${path.join(dir, 'prospects.json')}\n   ${path.join(dir, 'prospects.csv')}`);
  console.error(`\nNext: node bin/prospect.js verify --in ${path.join(dir, 'prospects.json')}`);
  return payload;
}

async function cmdVerify(args) {
  const { verifyProspects } = require('../lib/verify');
  const { file, data } = loadProspects(args);
  const n = Number(args.top || 25);
  const targets = data.prospects.slice(0, n);

  console.error(`\n🕵️  Verifying ${targets.length} prospects with a real browser...`);
  console.error(`   (checking guessed domains, then searching the open web)\n`);

  await verifyProspects(targets, {
    headless: args.headed ? false : true,
    delayMs: Number(args.delay || 2500),
    onProgress: (p, i, total) => {
      const verdict = p.verification.hasWebsite ? `❌ HAS SITE ${p.verification.foundUrl}` : '✅ no website';
      console.error(`   [${i}/${total}] ${p.name.slice(0, 40).padEnd(40)} ${verdict}`);
    },
  });

  targets.forEach(score);
  data.prospects.sort((a, b) => b.score - a.score);
  data.verifiedAt = new Date().toISOString();
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
  writeCsv(data.prospects, file.replace(/\.json$/, '.csv'));

  const confirmed = targets.filter((p) => p.verification.hasWebsite === false);
  console.error(`\n✅ ${confirmed.length}/${targets.length} confirmed with no website.`);
  console.error(`\nNext: node bin/prospect.js build --in ${file} --top 5 --shots`);
  return data;
}

async function cmdBuild(args) {
  const { file, data } = loadProspects(args);
  const n = Number(args.top || 5);
  const agency = agencyFromEnv(args);

  // Prefer verified leads; fall back to top-scored if nothing is verified yet.
  const verified = data.prospects.filter((p) => p.verification.hasWebsite === false);
  const pool = verified.length ? verified : data.prospects;
  const targets = pool.slice(0, n);

  const sitesDir = path.join(OUT(args), 'sites');
  ensureDir(sitesDir);

  console.error(`\n🏗️  Building ${targets.length} websites...\n`);
  const built = [];
  for (const p of targets) {
    const site = buildSite(p, {
      production: !!args.production,
      formEndpoint: args['form-endpoint'] || process.env.FORM_ENDPOINT,
      agency,
    });
    const dir = path.join(sitesDir, site.slug);
    ensureDir(dir);
    const htmlPath = path.join(dir, 'index.html');
    fs.writeFileSync(htmlPath, site.html);
    const kb = (Buffer.byteLength(site.html) / 1024).toFixed(0);
    console.error(`   ✓ ${p.name.slice(0, 38).padEnd(38)} → sites/${site.slug}/index.html (${kb} KB)`);
    built.push({ prospect: p, site, htmlPath, dir });
  }

  if (args.shots) {
    const { screenshotSite } = require('../lib/verify');
    console.error(`\n📸 Screenshotting...`);
    for (const b of built) {
      try {
        const shots = await screenshotSite(pathToFileURL(b.htmlPath).href, b.dir, b.site.slug);
        b.shots = shots;
        console.error(`   ✓ ${b.site.slug}: ${shots.map((s) => path.basename(s)).join(', ')}`);
      } catch (e) {
        console.error(`   ✗ ${b.site.slug}: ${e.message}`);
      }
    }
  }

  console.error(`\n💾 ${sitesDir}`);
  console.error(`\nNext: node bin/prospect.js outreach --in ${file} --top ${n}`);
  return built;
}

async function cmdOutreach(args) {
  const { data } = loadProspects(args);
  const n = Number(args.top || 5);
  const price = Number(args.price || 500);
  const agency = agencyFromEnv(args);
  const verified = data.prospects.filter((p) => p.verification.hasWebsite === false);
  const targets = (verified.length ? verified : data.prospects).slice(0, n);

  const dir = path.join(OUT(args), 'outreach');
  ensureDir(dir);
  console.error(`\n✉️  Writing outreach packs...\n`);

  const index = [];
  for (const p of targets) {
    const slug = require('../lib/site').slugify(p.name);
    const pack = outreachPack(p, {
      price,
      agency,
      previewUrl: args['preview-base'] ? `${String(args['preview-base']).replace(/\/$/, '')}/${slug}/` : undefined,
    });
    const body = [
      `PROSPECT: ${p.name}`,
      `${p.categoryLabel} · score ${p.score}/100`,
      `Phone: ${p.phone || '—'}   Email: ${p.email || '—'}`,
      `Address: ${[p.address.street, p.address.city, p.address.state, p.address.postcode].filter(Boolean).join(', ') || '—'}`,
      `Facebook: ${p.social.facebook || '—'}`,
      `Maps: ${p.mapsUrl || '—'}`,
      `Why this lead: ${p.scoreReasons.join(', ')}`,
      '',
      '='.repeat(72), '1. COLD EMAIL', '='.repeat(72), '', pack.email, '',
      '='.repeat(72), '2. FOLLOW-UP (send 3-4 days later)', '='.repeat(72), '', pack.followUp, '',
      '='.repeat(72), '3. PHONE SCRIPT', '='.repeat(72), '', pack.callScript, '',
      '='.repeat(72), '4. SMS', '='.repeat(72), '', pack.sms, '',
      '='.repeat(72), '5. PROPOSAL', '='.repeat(72), '', pack.proposal, '',
    ].join('\n');
    const file = path.join(dir, `${slug}.txt`);
    fs.writeFileSync(file, body);
    index.push({ name: p.name, score: p.score, phone: p.phone, email: p.email, file });
    console.error(`   ✓ ${p.name.slice(0, 40).padEnd(40)} → outreach/${slug}.txt`);
  }
  fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify(index, null, 2));
  console.error(`\n💾 ${dir}\n`);
  return index;
}

async function cmdRun(args) {
  await cmdFind(args);
  if (!args['no-verify']) await cmdVerify({ ...args, top: args['verify-top'] || 25 });
  await cmdBuild({ ...args, shots: args.shots ?? true });
  await cmdOutreach(args);
  console.error(`\n🎉 Pipeline complete. Review ${OUT(args)} before contacting anyone.\n`);
}

function cmdCategories() {
  console.log('\nPresets:');
  for (const [k, v] of Object.entries(PRESETS)) console.log(`  ${k.padEnd(16)} ${v.join(', ')}`);
  console.log('\nCategories:');
  for (const [k, v] of Object.entries(CATEGORIES)) console.log(`  ${k.padEnd(16)} ${v.label}`);
  console.log('');
}

const USAGE = `
website-prospector — find local businesses with no website, build them one, pitch it.

  find       --location "Austin, TX" [--category best_bets] [--radius 15] [--limit 200]
  verify     [--in out/prospects.json] [--top 25] [--headed] [--delay 2500]
  build      [--in out/prospects.json] [--top 5] [--shots] [--production]
  outreach   [--in out/prospects.json] [--top 5] [--price 500] [--preview-base URL]
  run        everything above, in order
  categories list available categories and presets

Your details (used in pitch copy) — flags or env vars:
  --agency-name / AGENCY_NAME        --agency-person / AGENCY_PERSON
  --agency-phone / AGENCY_PHONE      --agency-email  / AGENCY_EMAIL
  --agency-address / AGENCY_ADDRESS  (required on commercial email in the US)
`;

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cmd = args._[0];
  try {
    switch (cmd) {
      case 'find': await cmdFind(args); break;
      case 'verify': await cmdVerify(args); break;
      case 'build': await cmdBuild(args); break;
      case 'outreach': await cmdOutreach(args); break;
      case 'run': await cmdRun(args); break;
      case 'categories': cmdCategories(); break;
      default: console.log(USAGE); process.exit(cmd ? 1 : 0);
    }
  } catch (e) {
    console.error(`\n❌ ${e.message}\n`);
    process.exit(1);
  }
}

if (require.main === module) main();

module.exports = { cmdFind, cmdVerify, cmdBuild, cmdOutreach, parseArgs };
