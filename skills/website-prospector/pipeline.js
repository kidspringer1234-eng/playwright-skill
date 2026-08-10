#!/usr/bin/env node
/**
 * End to end in one command: find leads -> build demo sites -> write pitches.
 *
 *   node pipeline.js --location "Boise, ID" --niche plumber --top 5 \
 *     --your-name "Sam Ruiz" --your-phone "208-555-0100"
 *
 * Accepts every option from prospect.js, build.js, and outreach.js.
 */

const path = require('path');
const { parseArgs, writeJson, writeText, toCsv, log } = require('./lib/util');
const { prospect, CSV_COLUMNS } = require('./prospect');
const { buildSites } = require('./build');
const { buildPacks } = require('./outreach');
const { renderReport } = require('./lib/report');

async function main() {
  const args = parseArgs();
  if (!args.location || !args.niche) {
    console.error(
      'Usage: node pipeline.js --location "City, ST" --niche "plumber" [--top 5] [--source osm|places|maps]',
    );
    process.exit(1);
  }

  const outDir = path.resolve(args.out || './out');
  const price = Number(args.price || 500);
  const top = Number(args.top || 5);

  // 1. Find and qualify.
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
  log(`\n✅ ${qualified.length} qualified leads (of ${scanned} scanned)`);

  if (!qualified.length) {
    log('\nNothing qualified. Try a wider --radius, a different --niche, or --source places.\n');
    return;
  }

  // 2. Build demo sites for the best ones.
  const toBuild = qualified.slice(0, top);
  log(`\n🏗  Building ${toBuild.length} demo site${toBuild.length === 1 ? '' : 's'}…`);
  const built = buildSites(toBuild, { outDir, siteUrl: args['site-url'] });

  // 3. Write the matching pitch for each.
  log(`\n✉️  Writing ${built.length} outreach pack${built.length === 1 ? '' : 's'}…`);
  const packs = buildPacks(built, {
    outDir,
    price,
    demoUrl: args['demo-url'],
    yourName: args['your-name'],
    yourPhone: args['your-phone'],
    yourEmail: args['your-email'],
  });

  // Merge the generated asset paths back into the full lead list.
  const byId = new Map(packs.map((lead) => [lead.id, lead]));
  const leads = qualified.map((lead) => byId.get(lead.id) || lead);

  const meta = {
    location: args.location,
    niche: args.niche,
    source: args.source || 'osm',
    scanned,
    price,
    generatedAt: new Date().toISOString(),
  };

  writeJson(path.join(outDir, 'leads.json'), { meta, leads });
  writeText(path.join(outDir, 'leads.csv'), toCsv(leads, CSV_COLUMNS));
  writeText(path.join(outDir, 'report.html'), renderReport(leads, meta));

  log(`\n🎯 Done — ${leads.length} leads, ${built.length} sites ready to show.`);
  log(`\n   Open first: ${path.join(outDir, 'report.html')}`);
  log(`   Sites:      ${path.join(outDir, 'sites')}`);
  log(`   Pitches:    ${path.join(outDir, 'outreach')}`);
  log(`   Pipeline:   $${(built.length * price).toLocaleString()} across the ${built.length} built\n`);
  log('   Before contacting anyone: search their business name yourself to confirm');
  log('   the gap is real, and check the number against local do-not-call rules.\n');
}

main().catch((error) => {
  console.error(`\n❌ ${error.message}`);
  process.exit(1);
});
