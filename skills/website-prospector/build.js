#!/usr/bin/env node
/**
 * Step 2 — build the demo websites.
 *
 * Usage:
 *   node build.js --top 5
 *   node build.js --id osm-node-123456
 *   node build.js --all --leads ./out/leads.json
 *
 * Options:
 *   --leads   <path>  leads.json from prospect.js   (default: ./out/leads.json)
 *   --top     <n>     build the n highest-scoring leads
 *   --id      <id>    build one specific lead
 *   --all             build every qualified lead
 *   --out     <dir>   output directory              (default: ./out)
 *   --tagline <text>  override the hero tagline (single-lead builds)
 */

const path = require('path');
const { parseArgs, readJson, writeText, log } = require('./lib/util');
const { renderSite, siteSlug } = require('./lib/site/template');

function selectLeads(leads, args) {
  if (args.id) {
    const hit = leads.filter((lead) => lead.id === args.id);
    if (!hit.length) throw new Error(`No lead with id "${args.id}" in the leads file`);
    return hit;
  }
  if (args.all) return leads;
  const top = Number(args.top || 5);
  return leads.slice(0, top);
}

function buildSites(leads, { outDir, tagline, siteUrl }) {
  const built = [];
  for (const lead of leads) {
    const slug = siteSlug(lead);
    const dir = path.join(outDir, 'sites', slug);
    const file = path.join(dir, 'index.html');
    const html = renderSite(lead, {
      tagline: leads.length === 1 ? tagline : undefined,
      siteUrl,
    });
    writeText(file, html);

    // A short README so the buyer (or you) knows what to fill in.
    const markers = [...html.matchAll(/\[\[REPLACE: ([^\]]+)\]\]/g)].map((m) => m[1]);
    writeText(
      path.join(dir, 'README.md'),
      `# ${lead.name} — demo site

Single self-contained \`index.html\`. No build step, no dependencies.

**Preview:** open \`index.html\` in a browser.
**Host it:** drag this folder onto Netlify Drop, or push to GitHub Pages, or
upload \`index.html\` to any shared host. It works anywhere.

## Fill these in before you send it

${markers.length ? markers.map((m) => `- [ ] ${m}`).join('\n') : '- Nothing outstanding.'}

## Verified at build time

- Website status: ${lead.websiteStatus} — ${lead.websiteDetail}
- Source: ${lead.source}${lead.sourceUrl ? ` (${lead.sourceUrl})` : ''}
- Phone: ${lead.phone || '—'}
- Lead score: ${lead.score}/100

Business facts (name, phone, address, hours, rating) came from ${lead.source}.
Service descriptions are generic category copy — check them against what this
business actually offers before sending.
`,
    );

    built.push({ ...lead, slug, sitePath: path.relative(outDir, file) });
    log(`   ✓ ${lead.name} → ${file}${markers.length ? `  (${markers.length} placeholders)` : ''}`);
  }
  return built;
}

function main() {
  const args = parseArgs();
  const leadsPath = path.resolve(args.leads || './out/leads.json');
  const outDir = path.resolve(args.out || path.dirname(leadsPath));

  const data = readJson(leadsPath);
  const leads = data.leads || data;
  const selected = selectLeads(leads, args);

  log(`\n🏗  Building ${selected.length} site${selected.length === 1 ? '' : 's'}…`);
  const built = buildSites(selected, {
    outDir,
    tagline: args.tagline,
    siteUrl: args['site-url'],
  });

  log(`\n✅ ${built.length} sites in ${path.join(outDir, 'sites')}`);
  log('\nNext: node outreach.js --top ' + built.length + ' --your-name "Your Name" --your-phone "555-0100"\n');
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(`\n❌ ${error.message}`);
    process.exit(1);
  }
}

module.exports = { buildSites, selectLeads };
