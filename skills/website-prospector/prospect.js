#!/usr/bin/env node
/**
 * Step 1 — find and qualify leads.
 *
 * Usage:
 *   node prospect.js --location "Boise, ID" --niche plumber
 *   node prospect.js --location "Austin, TX" --niche roofing --source places --limit 60
 *   node prospect.js --location "Leeds, UK" --niche "dog groomer" --include-weak
 *
 * Options:
 *   --location   <string>  city/area to search                        (required)
 *   --niche      <string>  business type, free text                   (required)
 *   --source     osm|places|maps                                      (default: osm)
 *   --radius     <metres>  search radius for osm/places               (default: 15000)
 *   --limit      <n>       max qualified leads to keep                (default: 40)
 *   --include-weak         also keep live-but-poor sites as leads
 *   --out        <dir>     output directory                           (default: ./out)
 *   --concurrency <n>      parallel website checks                    (default: 8)
 */

const path = require('path');
const {
  parseArgs,
  writeJson,
  writeText,
  toCsv,
  log,
  slugify,
} = require('./lib/util');
const { classifyWebsite, isQualified } = require('./lib/verify');
const { scoreLead, byScoreDesc } = require('./lib/score');
const { renderReport } = require('./lib/report');

const SOURCES = {
  osm: () => require('./lib/sources/osm'),
  places: () => require('./lib/sources/places'),
  maps: () => require('./lib/sources/maps'),
  fixture: () => require('./lib/sources/fixture'),
};

const CSV_COLUMNS = [
  'score',
  'tier',
  'name',
  'websiteStatus',
  'websiteDetail',
  'phone',
  'phoneE164',
  'email',
  'street',
  'city',
  'region',
  'postcode',
  'category',
  'industry',
  'rating',
  'reviews',
  'website',
  'source',
  'sourceUrl',
];

/** Run an async mapper over items with a fixed worker pool. */
async function mapPool(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(runners);
  return results;
}

function dedupe(leads) {
  const seen = new Map();
  for (const lead of leads) {
    const key = lead.phoneE164 || `${slugify(lead.name)}|${slugify(lead.street || lead.city || '')}`;
    if (!seen.has(key)) seen.set(key, lead);
  }
  return [...seen.values()];
}

async function prospect(options) {
  const {
    location,
    niche,
    source = 'osm',
    radius = 15000,
    limit = 40,
    includeWeak = false,
    concurrency = 8,
    headless = true,
  } = options;

  if (!SOURCES[source]) {
    throw new Error(`Unknown --source "${source}". Use one of: ${Object.keys(SOURCES).join(', ')}`);
  }

  log(`\n🔎 Searching ${source} for "${niche}" near "${location}"`);
  const raw = await SOURCES[source]().search({
    location,
    niche,
    radius,
    limit,
    headless,
  });
  log(`   found ${raw.length} businesses`);

  const candidates = dedupe(raw);
  if (candidates.length !== raw.length) {
    log(`   ${raw.length - candidates.length} duplicates merged`);
  }

  log(`\n🌐 Verifying websites (${concurrency} at a time)…`);
  let checked = 0;
  const verified = await mapPool(candidates, Number(concurrency), async (lead) => {
    const result = await classifyWebsite(lead.website);
    checked++;
    if (checked % 10 === 0) log(`   …${checked}/${candidates.length}`);
    return {
      ...lead,
      websiteStatus: result.status,
      websiteDetail: result.detail,
      websiteFinalUrl: result.finalUrl,
      websiteSignals: result.signals,
    };
  });

  const qualified = verified
    .filter((lead) => isQualified(lead.websiteStatus, { includeWeak }))
    .map((lead) => ({ ...lead, ...scoreLead(lead) }))
    .sort(byScoreDesc)
    .slice(0, Number(limit));

  const breakdown = verified.reduce((acc, lead) => {
    acc[lead.websiteStatus] = (acc[lead.websiteStatus] || 0) + 1;
    return acc;
  }, {});

  return { qualified, scanned: verified.length, breakdown };
}

async function main() {
  const args = parseArgs();
  if (!args.location || !args.niche) {
    console.error(
      'Usage: node prospect.js --location "City, ST" --niche "plumber" [--source osm|places|maps] [--limit 40] [--include-weak]',
    );
    process.exit(1);
  }

  const outDir = path.resolve(args.out || './out');
  const { qualified, scanned, breakdown } = await prospect({
    location: args.location,
    niche: args.niche,
    source: args.source || 'osm',
    radius: args.radius || 15000,
    limit: args.limit || 40,
    includeWeak: Boolean(args['include-weak']),
    concurrency: args.concurrency || 8,
    headless: args.headless !== 'false',
  });

  log('\n📊 Website status across everything scanned:');
  for (const [status, count] of Object.entries(breakdown).sort((a, b) => b[1] - a[1])) {
    log(`   ${status.padEnd(12)} ${count}`);
  }

  const meta = {
    location: args.location,
    niche: args.niche,
    source: args.source || 'osm',
    scanned,
    generatedAt: new Date().toISOString(),
  };

  writeJson(path.join(outDir, 'leads.json'), { meta, leads: qualified });
  writeText(path.join(outDir, 'leads.csv'), toCsv(qualified, CSV_COLUMNS));
  writeText(
    path.join(outDir, 'report.html'),
    renderReport(qualified, { ...meta, price: args.price || 500 }),
  );

  log(`\n✅ ${qualified.length} qualified leads (of ${scanned} scanned)`);
  qualified.slice(0, 10).forEach((lead, i) => {
    log(
      `   ${String(i + 1).padStart(2)}. [${lead.score}] ${lead.name} — ${lead.websiteDetail}${lead.phone ? ` — ${lead.phone}` : ''}`,
    );
  });
  log(`\n   ${path.join(outDir, 'leads.json')}`);
  log(`   ${path.join(outDir, 'leads.csv')}`);
  log(`   ${path.join(outDir, 'report.html')}`);
  log('\nNext: node build.js --top 5     (build demo sites)\n');
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`\n❌ ${error.message}`);
    process.exit(1);
  });
}

module.exports = { prospect, mapPool, dedupe, CSV_COLUMNS };
