#!/usr/bin/env node
/**
 * The whole run in one command: find -> verify -> build -> screenshot -> pitch.
 *
 *   node scripts/pipeline.mjs --place "Springfield, Illinois" --niche plumber --top 5
 *
 * Or resume from an existing prospect file:
 *   node scripts/pipeline.mjs --in ./out/prospects.json --top 5
 */

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { c, parseArgs, readJson } from '../lib/io.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const args = parseArgs(process.argv.slice(2));

if (args.help || (!args.place && !args.in)) {
  console.log(`
${c.bold('pipeline')} - find prospects, verify them, build sites, write the pitch

  --place "Springfield, Illinois"   Where to prospect
  --in ./out/prospects.json         ...or reuse an earlier search
  --niche plumber,electrician       Filter to these trades
  --radius 15000                    Search radius in metres
  --top 5                           How many sites to build (default 5)
  --out ./out                       Output directory
  --skip-verify                     Faster, but you may pitch someone who has a site
  --skip-screenshots                Skip Playwright preview images
  --demo                            Banner the sites as previews (recommended)
  --reviews                         Include a reviews section
  --seller ./seller.json            Your name, phone, email and price
`);
  process.exit(args.help ? 0 : 1);
}

const outDir = args.out || './out';
const top = Number(args.top) || 5;
const prospectFile = args.in || `${outDir}/prospects.json`;

const passthrough = (flags) => flags.flatMap((flag) => (args[flag] === undefined ? [] : args[flag] === true ? [`--${flag}`] : [`--${flag}`, String(args[flag])]));

function run(script, scriptArgs, { optional = false } = {}) {
  console.log(`\n${c.cyan('>')} ${c.bold(script)} ${c.dim(scriptArgs.join(' '))}`);
  const result = spawnSync(process.execPath, [resolve(here, script), ...scriptArgs], { stdio: 'inherit' });
  if (result.status !== 0) {
    if (optional) {
      console.log(c.yellow(`  ${script} did not complete - continuing.`));
      return false;
    }
    process.exit(result.status || 1);
  }
  return true;
}

// 1. Find
if (!args.in) {
  run('find-prospects.mjs', [
    '--place', String(args.place),
    '--out', outDir,
    '--require-phone',
    ...passthrough(['niche', 'radius', 'limit']),
  ]);
} else if (!existsSync(resolve(prospectFile))) {
  console.error(c.red(`${prospectFile} does not exist.`));
  process.exit(1);
}

// 2. Verify (unless skipped) - stops you pitching someone who already has a site.
if (!args['skip-verify']) {
  run('verify-prospects.mjs', ['--in', prospectFile, '--limit', String(Math.max(top * 3, 15))], { optional: true });
}

// 3. Build a site + sales pack for each of the top prospects.
const data = readJson(prospectFile);
const qualified = data.prospects
  .filter((p) => !args['skip-verify'] ? ['no-site', 'social-only', 'unchecked'].includes(p.verified) : true)
  .slice(0, top);

if (!qualified.length) {
  console.log(c.yellow('\nNo qualified prospects left after verification. Try another niche or a wider radius.'));
  process.exit(0);
}

const siteFlags = [...passthrough(['reviews', 'demo', 'form-endpoint', 'seller', 'seller-name', 'seller-phone', 'seller-email', 'price', 'demo-base'])];

for (const [index] of qualified.entries()) {
  run('generate-site.mjs', ['--in', prospectFile, '--index', String(index), '--out', `${outDir}/sites`, ...siteFlags]);
}

// 4. Sales pack
run('outreach.mjs', ['--in', prospectFile, '--all', '--top', String(top), '--out', `${outDir}/sites`, ...passthrough(['seller', 'seller-name', 'seller-phone', 'seller-email', 'price', 'demo-base'])]);

// 5. Preview images for the pitch
if (!args['skip-screenshots']) {
  run('screenshot-site.mjs', ['--all', '--dir', `${outDir}/sites`], { optional: true });
}

console.log(`\n${c.green(c.bold('Done.'))} ${qualified.length} prospect${qualified.length > 1 ? 's' : ''} ready in ${outDir}/sites/\n`);
for (const p of qualified) {
  console.log(`  ${c.bold(p.name)} ${c.dim(`- ${p.phone || 'no phone'} - ${p.verified}`)}`);
}
console.log(c.dim(`
Next:
  1. Open each out/sites/<name>/index.html and fill in the placeholders.
  2. Deploy the demos (drag the folder to app.netlify.com/drop).
  3. Work through out/sites/<name>/outreach.md - phone beats email.`));
