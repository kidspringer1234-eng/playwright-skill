#!/usr/bin/env node
/**
 * Find local businesses with no website on record.
 *
 * Usage:
 *   node scripts/find-prospects.mjs --place "Springfield, Illinois" \
 *     [--radius 15000] [--niche plumber,electrician] [--limit 50] \
 *     [--require-phone] [--out ./out]
 */

import { dedupe, fetchBusinesses, geocode, scoreProspect, toProspect } from '../lib/osm.mjs';
import { NICHE_KEYS, getNiche } from '../lib/niches.mjs';
import { c, parseArgs, toCsv, writeFile, writeJson } from '../lib/io.mjs';

const args = parseArgs(process.argv.slice(2));
const place = args.place || args._[0];

if (!place || args.help) {
  console.log(`
${c.bold('find-prospects')} - businesses in an area with no website

  --place "Springfield, Illinois"   Required. Town, city or neighbourhood.
  --radius 15000                    Search radius in metres (default 15000).
  --niche plumber,salon             Filter to these niches. Omit for all.
  --limit 50                        Keep the top N by score (default 50).
  --require-phone                   Drop anything with no phone number.
  --out ./out                       Output directory (default ./out).

Known niches: ${NICHE_KEYS.join(', ')}
`);
  process.exit(args.help ? 0 : 1);
}

const radius = Number(args.radius) || 15000;
const limit = Number(args.limit) || 50;
const outDir = args.out || './out';
const nicheFilter = args.niche && args.niche !== true
  ? new Set(String(args.niche).split(',').map((n) => n.trim()))
  : null;

if (nicheFilter) {
  const unknown = [...nicheFilter].filter((n) => !NICHE_KEYS.includes(n));
  if (unknown.length) {
    console.error(c.red(`Unknown niche(s): ${unknown.join(', ')}`));
    console.error(`Known niches: ${NICHE_KEYS.join(', ')}`);
    process.exit(1);
  }
}

console.log(c.dim(`Locating "${place}"...`));
const origin = await geocode(place);
console.log(`${c.green('Found')} ${origin.displayName}`);
console.log(c.dim(`Querying OpenStreetMap within ${(radius / 1000).toFixed(1)} km (this can take 30-90s)...`));

const elements = await fetchBusinesses({ lat: origin.lat, lon: origin.lon, radius });
console.log(c.dim(`${elements.length} businesses in range.`));

let prospects = elements
  .map((el) => toProspect(el, origin))
  .filter(Boolean)
  .filter((p) => !nicheFilter || nicheFilter.has(p.niche))
  .filter((p) => !args['require-phone'] || p.phone);

prospects = dedupe(prospects.map((p) => ({ ...p, score: scoreProspect(p) })))
  .sort((a, b) => b.score - a.score)
  .slice(0, limit);

if (!prospects.length) {
  console.log(c.yellow('\nNo prospects matched. Try a larger --radius, drop --require-phone, or widen --niche.'));
  process.exit(0);
}

const jsonPath = writeJson(`${outDir}/prospects.json`, { place, origin, radius, generatedAt: new Date().toISOString(), prospects });
const csvPath = writeFile(`${outDir}/prospects.csv`, toCsv(prospects));

const withPhone = prospects.filter((p) => p.phone).length;
console.log(`\n${c.bold(`${prospects.length} prospects with no website`)}  ${c.dim(`(${withPhone} reachable by phone)`)}\n`);

const pad = (s, n) => String(s).slice(0, n).padEnd(n);
console.log(c.dim(`${pad('#', 3)}${pad('BUSINESS', 34)}${pad('TYPE', 16)}${pad('PHONE', 18)}SCORE`));
for (const [i, p] of prospects.slice(0, 25).entries()) {
  console.log(`${pad(i + 1, 3)}${pad(p.name, 34)}${pad(getNiche(p.niche).label, 16)}${pad(p.phone || '-', 18)}${p.score}`);
}
if (prospects.length > 25) console.log(c.dim(`... and ${prospects.length - 25} more in the CSV`));

console.log(`\n${c.green('Saved')} ${jsonPath}\n${c.green('Saved')} ${csvPath}`);
console.log(c.dim('\nNext: node scripts/verify-prospects.mjs --in ' + outDir + '/prospects.json'));
console.log(c.dim('OSM listings go stale - verify before you contact anyone.'));
