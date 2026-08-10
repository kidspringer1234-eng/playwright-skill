#!/usr/bin/env node
/**
 * Build a complete, self-contained website for one prospect.
 *
 * From a prospect file:
 *   node scripts/generate-site.mjs --in ./out/prospects.json --index 0 --demo
 *
 * Or from scratch, for a business you found yourself:
 *   node scripts/generate-site.mjs --business "Joe's Plumbing" --niche plumber \
 *     --phone "(555) 010-1234" --city "Springfield" --state IL --address "12 Main St"
 */

import { NICHE_KEYS, getNiche } from '../lib/niches.mjs';
import { placeholderChecklist, renderSite } from '../lib/site.mjs';
import { renderSiteReadme } from '../lib/copy.mjs';
import { loadSeller } from '../lib/seller.mjs';
import { normalizePhone } from '../lib/osm.mjs';
import { c, parseArgs, readJson, slugify, writeFile } from '../lib/io.mjs';

const args = parseArgs(process.argv.slice(2));

if (args.help || (!args.business && !args.in)) {
  console.log(`
${c.bold('generate-site')} - build a sellable one-page website

From a prospect list:
  --in ./out/prospects.json   Prospect file from find-prospects
  --index 0                   Which prospect (default 0, the top-scoring one)
  --name "Joe's Plumbing"     ...or pick by name instead of index

Or entirely by hand:
  --business "Joe's Plumbing" Business name (required in manual mode)
  --niche plumber             ${NICHE_KEYS.slice(0, 8).join(', ')}, ...
  --phone / --email / --address / --city / --state / --hours

Options:
  --out ./out/sites           Output directory
  --demo                      Add the "preview, not live yet" banner
  --reviews                   Include a reviews section (placeholders to fill)
  --services "A,B,C"          Override the default service list
  --tagline "..."             Override the hero tagline
  --form-endpoint URL         Formspree/Netlify endpoint for the contact form
  --seller ./seller.json      Your details (name, phone, price, demoBase)
`);
  process.exit(args.help ? 0 : 1);
}

const seller = loadSeller(args);

let prospect;
if (args.in) {
  const data = readJson(args.in);
  const list = data.prospects || [];
  prospect = args.name && args.name !== true
    ? list.find((p) => p.name.toLowerCase().includes(String(args.name).toLowerCase()))
    : list[Number(args.index) || 0];
  if (!prospect) {
    console.error(c.red(`No matching prospect in ${args.in}.`));
    process.exit(1);
  }
} else {
  const phone = normalizePhone(args.phone === true ? '' : args.phone);
  prospect = {
    name: String(args.business),
    niche: NICHE_KEYS.includes(args.niche) ? args.niche : 'generic',
    phone: phone.display,
    phoneDial: phone.dial,
    email: args.email === true ? '' : (args.email || ''),
    address: [args.address, args.city, args.state].filter((v) => v && v !== true).join(', '),
    street: args.address === true ? '' : (args.address || ''),
    city: args.city === true ? '' : (args.city || ''),
    state: args.state === true ? '' : (args.state || ''),
    postcode: '',
    country: args.country === true ? '' : (args.country || 'US'),
    hours: args.hours === true ? '' : (args.hours || ''),
    social: '',
    lat: null,
    lon: null,
    osmUrl: 'manually entered',
    mapsUrl: '',
  };
  if (!NICHE_KEYS.includes(args.niche)) {
    console.log(c.yellow(`Niche "${args.niche || '(none)'}" not recognised - using "generic". Options: ${NICHE_KEYS.join(', ')}`));
  }
}

const html = renderSite(prospect, {
  services: args.services && args.services !== true ? String(args.services).split(',').map((s) => s.trim()) : null,
  tagline: args.tagline === true ? null : args.tagline,
  formEndpoint: args['form-endpoint'] === true ? null : args['form-endpoint'],
  reviews: Boolean(args.reviews),
  demo: Boolean(args.demo),
  sellerName: seller.name,
  sellerPhone: seller.phone,
});

const slug = slugify(prospect.name);
const dir = `${args.out || './out/sites'}/${slug}`;
const checklist = placeholderChecklist(html);

const htmlPath = writeFile(`${dir}/index.html`, html);
writeFile(`${dir}/README.md`, renderSiteReadme(prospect, seller, slug, checklist));

const kb = (Buffer.byteLength(html) / 1024).toFixed(1);
console.log(`${c.green('Built')} ${c.bold(prospect.name)} ${c.dim(`(${getNiche(prospect.niche).label}, ${kb} KB, single file)`)}`);
console.log(`  ${htmlPath}`);
if (checklist.length) {
  console.log(c.yellow(`\n  ${checklist.length} placeholder${checklist.length > 1 ? 's' : ''} to fill before you sell it:`));
  for (const item of checklist) console.log(`  ${item.replace('- [ ] ', '- ')}`);
}
console.log(c.dim(`\n  Preview:  npx serve ${dir}`));
