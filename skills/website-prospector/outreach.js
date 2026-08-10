#!/usr/bin/env node
/**
 * Step 3 — generate the outreach pack for each lead.
 *
 * Usage:
 *   node outreach.js --top 5 --your-name "Sam" --your-phone "555-0100"
 *   node outreach.js --id osm-node-123456 --demo-url https://example.netlify.app
 *
 * Options:
 *   --leads       <path>  leads.json                 (default: ./out/leads.json)
 *   --top | --id | --all  which leads (default: top 5)
 *   --price       <n>     offer price                (default: 500)
 *   --demo-url    <url>   where the demo is hosted; falls back to the local path
 *   --your-name   <text>
 *   --your-phone  <text>
 *   --your-email  <text>
 *   --out         <dir>   output directory           (default: alongside leads.json)
 */

const path = require('path');
const { parseArgs, readJson, writeText, log } = require('./lib/util');
const { siteSlug } = require('./lib/site/template');
const { renderPack } = require('./lib/outreach/templates');
const { selectLeads } = require('./build');

function buildPacks(leads, options) {
  const { outDir, price, demoUrl, yourName, yourPhone, yourEmail } = options;
  const packs = [];

  for (const lead of leads) {
    const slug = lead.slug || siteSlug(lead);
    const file = path.join(outDir, 'outreach', `${slug}.md`);
    const resolvedDemo =
      demoUrl ||
      (lead.sitePath ? `./${lead.sitePath}` : `./sites/${slug}/index.html`);

    writeText(
      file,
      renderPack(lead, {
        price,
        demoUrl: resolvedDemo,
        yourName,
        yourPhone,
        yourEmail,
      }),
    );
    packs.push({ ...lead, slug, outreachPath: path.relative(outDir, file) });
    log(`   ✓ ${lead.name} → ${file}`);
  }
  return packs;
}

function main() {
  const args = parseArgs();
  const leadsPath = path.resolve(args.leads || './out/leads.json');
  const outDir = path.resolve(args.out || path.dirname(leadsPath));

  const data = readJson(leadsPath);
  const leads = data.leads || data;
  const selected = selectLeads(leads, args);

  log(`\n✉️  Writing ${selected.length} outreach pack${selected.length === 1 ? '' : 's'}…`);
  const packs = buildPacks(selected, {
    outDir,
    price: Number(args.price || 500),
    demoUrl: args['demo-url'],
    yourName: args['your-name'],
    yourPhone: args['your-phone'],
    yourEmail: args['your-email'],
  });

  log(`\n✅ ${packs.length} packs in ${path.join(outDir, 'outreach')}`);
  log('   Each pack has: 2 emails, SMS, voicemail script, walk-in opener,');
  log('   2 follow-ups, objection handling, and a pre-send checklist.\n');
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(`\n❌ ${error.message}`);
    process.exit(1);
  }
}

module.exports = { buildPacks };
