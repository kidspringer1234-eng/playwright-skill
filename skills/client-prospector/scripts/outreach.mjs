#!/usr/bin/env node
/**
 * Write the sales pack for a prospect: outreach scripts, service agreement
 * and a deposit invoice, all filled in with their details and your price.
 *
 * Usage:
 *   node scripts/outreach.mjs --in ./out/prospects.json --index 0
 *   node scripts/outreach.mjs --in ./out/prospects.json --all --top 10
 */

import { renderAgreement, renderInvoice, renderOutreach } from '../lib/copy.mjs';
import { loadSeller } from '../lib/seller.mjs';
import { c, parseArgs, readJson, slugify, writeFile } from '../lib/io.mjs';

const args = parseArgs(process.argv.slice(2));
const inPath = args.in || './out/prospects.json';
const outDir = args.out || './out/sites';
const seller = loadSeller(args);

if (args.help) {
  console.log(`
${c.bold('outreach')} - emails, call scripts, agreement and invoice per prospect

  --in ./out/prospects.json   Prospect file
  --index 0                   Single prospect by position
  --all --top 10              Or the top N prospects
  --out ./out/sites           Written alongside each generated site
  --seller ./seller.json      Your details (name, business, phone, email, price)
`);
  process.exit(0);
}

const data = readJson(inPath);
const list = data.prospects || [];
const targets = args.all
  ? list.slice(0, Number(args.top) || 10)
  : [list[Number(args.index) || 0]].filter(Boolean);

if (!targets.length) {
  console.error(c.red(`No prospects found in ${inPath}.`));
  process.exit(1);
}

for (const p of targets) {
  const slug = slugify(p.name);
  const dir = `${outDir}/${slug}`;
  writeFile(`${dir}/outreach.md`, renderOutreach(p, seller, slug));
  writeFile(`${dir}/agreement.md`, renderAgreement(p, seller));
  writeFile(`${dir}/invoice.md`, renderInvoice(p, seller, { number: slug.slice(0, 8).toUpperCase(), deposit: true }));
  console.log(`${c.green('Sales pack')} ${p.name} ${c.dim(`-> ${dir}/`)}`);
}

if (seller.name === '[Your name]') {
  console.log(c.yellow('\nHeads up: your own details are still placeholders.'));
  console.log(c.dim('Create seller.json (see seller.example.json) or pass --seller-name --seller-phone --seller-email.'));
}
