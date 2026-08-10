#!/usr/bin/env node
'use strict';

/**
 * website-lead-agent
 *
 * Pipeline: find -> verify -> build -> pitch -> shots.
 * Every stage reads and writes the same leads.json, so stages can be re-run
 * independently without redoing the network work of the stage before it.
 */

const fs = require('node:fs');
const path = require('node:path');

const { geocode } = require('../lib/geo');
const { fetchElements } = require('../lib/sources/overpass');
const { buildLeads } = require('../lib/leads');
const { verifyLeads } = require('../lib/verify');
const { renderSite } = require('../lib/site');
const { buildOutreach, DEFAULT_SELLER } = require('../lib/outreach');
const store = require('../lib/store');
const { captureSites, playwrightAvailable, siteEntriesFrom } = require('../lib/screenshot');

const DEFAULTS = {
  radius: 5000,
  limit: 60,
  verifyLimit: 25,
  top: 10,
  out: path.resolve(process.cwd(), 'leads-out'),
};

/* ------------------------------------------------------------------ args -- */

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith('--')) {
      args._.push(token);
      continue;
    }
    const [rawKey, inlineValue] = token.slice(2).split(/=(.*)/s);
    const key = rawKey.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    const next = argv[i + 1];
    if (inlineValue !== undefined) {
      args[key] = inlineValue;
    } else if (next === undefined || next.startsWith('--')) {
      args[key] = true;
    } else {
      args[key] = next;
      i++;
    }
  }
  return args;
}

function num(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function outDir(args) {
  return path.resolve(args.out ? String(args.out) : DEFAULTS.out);
}

function sellerFrom(args) {
  let fromFile = {};
  if (args.seller && typeof args.seller === 'string') {
    fromFile = JSON.parse(fs.readFileSync(path.resolve(args.seller), 'utf8'));
  }
  const flags = {
    name: args.sellerName,
    business: args.sellerBusiness,
    phone: args.sellerPhone,
    email: args.sellerEmail,
    address: args.sellerAddress,
    price: args.price !== undefined ? num(args.price, 500) : undefined,
  };
  for (const key of Object.keys(flags)) {
    if (flags[key] === undefined) delete flags[key];
  }
  return { ...DEFAULT_SELLER, ...fromFile, ...flags };
}

/* ----------------------------------------------------------------- output -- */

const log = (...parts) => console.log(...parts);
const step = (message) => console.log(`\n[1m${message}[0m`);
const ok = (message) => console.log(`  [32m✓[0m ${message}`);
const warn = (message) => console.log(`  [33m![0m ${message}`);

function summarize(leads, top = 10) {
  const width = Math.min(
    38,
    Math.max(12, ...leads.slice(0, top).map((l) => l.name.length)),
  );
  for (const lead of leads.slice(0, top)) {
    const status = lead.verification ? lead.verification.status : 'unverified';
    log(
      `  ${String(lead.score).padStart(3)}  ${lead.name.padEnd(width).slice(0, width)}  ` +
        `${(lead.phone || 'no phone').padEnd(16)}  ${lead.category.padEnd(18).slice(0, 18)}  ${status}`,
    );
  }
  if (leads.length > top) log(`  … and ${leads.length - top} more`);
}

/* --------------------------------------------------------------- commands -- */

async function cmdFind(args) {
  const location = args.location || args._[1];
  if (!location) throw new Error('--location is required, e.g. --location "Springfield, IL"');

  const radius = num(args.radius, DEFAULTS.radius);
  const limit = num(args.limit, DEFAULTS.limit);

  step(`Finding businesses with no website near ${location}`);
  const area = await geocode(String(location));
  ok(`Centre: ${area.label} (${area.lat.toFixed(4)}, ${area.lon.toFixed(4)})`);

  const elements = await fetchElements({
    lat: area.lat,
    lon: area.lon,
    radiusMeters: radius,
  });
  ok(`OpenStreetMap returned ${elements.length} businesses within ${(radius / 1000).toFixed(1)} km`);

  let leads = buildLeads(elements, { center: area, area });

  if (args.category) {
    const wanted = String(args.category)
      .split(',')
      .map((s) => s.trim().toLowerCase());
    leads = leads.filter((lead) => wanted.includes(lead.packKey));
    ok(`Filtered to categories: ${wanted.join(', ')}`);
  }
  if (args.withPhone) {
    leads = leads.filter((lead) => Boolean(lead.phone));
  }
  if (args.minScore) {
    leads = leads.filter((lead) => lead.score >= num(args.minScore, 0));
  }

  leads = leads.slice(0, limit);
  ok(`${leads.length} candidate leads with no website tag`);

  const dir = store.ensureDir(outDir(args));
  const meta = {
    location: area.label,
    center: { lat: area.lat, lon: area.lon },
    radiusMeters: radius,
    price: num(args.price, 500),
  };
  store.save(dir, leads, meta);
  fs.writeFileSync(path.join(dir, 'leads.csv'), store.toCsv(leads));
  store.writeDashboard(dir, leads, meta);

  log('');
  summarize(leads, 15);
  log(`\nSaved to ${dir}`);
  return { dir, leads, meta };
}

async function cmdVerify(args) {
  const dir = outDir(args);
  const state = store.load(dir);
  const limit = num(args.limit, DEFAULTS.verifyLimit);

  step(`Verifying the top ${Math.min(limit, state.leads.length)} leads actually have no website`);
  warn('Each check is a live web search, paced to stay polite. This takes a minute.');

  const leads = await verifyLeads(state.leads, {
    limit,
    strict: Boolean(args.strict),
    onProgress: (lead, done, total) => {
      const mark =
        lead.verification.status === 'has-website'
          ? '[31m✗[0m'
          : lead.verification.status === 'inconclusive'
            ? '[33m?[0m'
            : '[32m✓[0m';
      log(`  ${mark} [${done}/${total}] ${lead.name} — ${lead.verification.status}`);
    },
  });

  const counts = leads.reduce((acc, lead) => {
    const key = (lead.verification && lead.verification.status) || 'unverified';
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});

  store.save(dir, leads, state);
  fs.writeFileSync(path.join(dir, 'leads.csv'), store.toCsv(leads));
  store.writeDashboard(dir, leads, state);

  log('');
  for (const [status, count] of Object.entries(counts)) ok(`${status}: ${count}`);
  return { dir, leads, meta: state };
}

function selectForBuild(leads, args) {
  const top = num(args.top, DEFAULTS.top);

  let selected = leads.filter(
    (lead) => !lead.verification || lead.verification.status !== 'has-website',
  );
  if (args.verifiedOnly) {
    selected = selected.filter(
      (lead) =>
        lead.verification &&
        ['no-website', 'social-only'].includes(lead.verification.status),
    );
  }
  if (args.only) {
    const wanted = String(args.only).toLowerCase();
    selected = selected.filter(
      (lead) => lead.slug === wanted || lead.id === args.only,
    );
  }
  return selected.slice(0, top);
}

async function cmdBuild(args) {
  const dir = outDir(args);
  const state = store.load(dir);
  const selected = selectForBuild(state.leads, args);

  step(`Building websites for ${selected.length} leads`);
  const built = new Map();

  for (const lead of selected) {
    const siteDir = store.ensureDir(path.join(dir, 'sites', lead.slug));
    const siteFile = path.join(siteDir, 'index.html');
    fs.writeFileSync(
      siteFile,
      renderSite(lead, {
        agency: args.agency && String(args.agency),
        agencyUrl: args.agencyUrl && String(args.agencyUrl),
      }),
    );
    built.set(lead.id, siteFile);
    ok(`${lead.name} → ${path.relative(dir, siteFile)}`);
  }

  const leads = state.leads.map((lead) =>
    built.has(lead.id) ? { ...lead, siteFile: built.get(lead.id) } : lead,
  );

  store.save(dir, leads, state);
  store.writeDashboard(dir, leads, state);
  fs.writeFileSync(path.join(dir, 'leads.csv'), store.toCsv(leads));
  return { dir, leads, meta: state };
}

async function cmdPitch(args) {
  const dir = outDir(args);
  const state = store.load(dir);
  const seller = sellerFrom(args);
  const targets = state.leads.filter((lead) => lead.siteFile);

  if (!targets.length) {
    throw new Error('No sites built yet — run "build" first.');
  }

  step(`Writing outreach packs for ${targets.length} leads`);
  if (seller.name === DEFAULT_SELLER.name) {
    warn('Using placeholder seller details. Pass --seller-name/--seller-phone/--seller-email.');
  }

  const updates = new Map();
  for (const lead of targets) {
    const siteDir = path.dirname(lead.siteFile);
    const previewUrl = args.previewBase
      ? `${String(args.previewBase).replace(/\/$/, '')}/${lead.slug}/`
      : `file://${path.resolve(lead.siteFile)}`;

    const pack = buildOutreach(lead, seller, { previewUrl });
    const outreachFile = path.join(siteDir, 'OUTREACH.txt');
    const proposalFile = path.join(siteDir, 'PROPOSAL.html');

    fs.writeFileSync(outreachFile, pack.text);
    fs.writeFileSync(proposalFile, pack.proposalHtml);
    updates.set(lead.id, { outreachFile, proposalFile, previewUrl });
    ok(`${lead.name} → ${path.relative(dir, outreachFile)}`);
  }

  const leads = state.leads.map((lead) =>
    updates.has(lead.id) ? { ...lead, ...updates.get(lead.id) } : lead,
  );

  store.save(dir, leads, { ...state, price: seller.price });
  store.writeDashboard(dir, leads, { ...state, price: seller.price });
  fs.writeFileSync(path.join(dir, 'leads.csv'), store.toCsv(leads));
  return { dir, leads, meta: state };
}

async function cmdShots(args) {
  const dir = outDir(args);
  const state = store.load(dir);
  const entries = siteEntriesFrom(state.leads);

  if (!entries.length) throw new Error('No built sites to screenshot — run "build" first.');
  if (!playwrightAvailable()) {
    warn('Playwright not installed; skipping screenshots. Run "npm run setup" to enable them.');
    return { dir, leads: state.leads, meta: state };
  }

  step(`Capturing previews for ${entries.length} sites`);
  const shots = await captureSites(entries, {
    headless: args.headed ? false : true,
    onProgress: (entry, done, total) => ok(`[${done}/${total}] ${entry.name}`),
  });

  const byFile = new Map(shots.map((shot) => [shot.siteFile, shot]));
  const leads = state.leads.map((lead) => {
    const shot = lead.siteFile && byFile.get(lead.siteFile);
    return shot
      ? { ...lead, desktopShot: shot.desktopShot, mobileShot: shot.mobileShot }
      : lead;
  });

  store.save(dir, leads, state);
  return { dir, leads, meta: state };
}

async function cmdDemo(args) {
  const dir = store.ensureDir(outDir(args));
  const fixture = JSON.parse(
    fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'overpass-sample.json'), 'utf8'),
  );

  step('Demo mode — using bundled sample data, no network calls');
  warn('These are invented businesses with 555 numbers. Nothing here is a real lead.');

  const center = fixture.center;
  const leads = buildLeads(fixture.elements, { center, area: fixture.area });
  const meta = {
    location: `${fixture.area.city}, ${fixture.area.state} (sample data)`,
    center,
    radiusMeters: 5000,
    price: num(args.price, 500),
    demo: true,
  };

  store.save(dir, leads, meta);
  ok(`${leads.length} sample leads`);
  log('');
  summarize(leads, 20);

  await cmdBuild({ ...args, out: dir, top: num(args.top, leads.length) });
  await cmdPitch({ ...args, out: dir });
  if (!args.noShots) await cmdShots({ ...args, out: dir });

  const final = store.load(dir);
  store.writeDashboard(dir, final.leads, meta);
  log(`\nOpen ${path.join(dir, 'index.html')} to see the pipeline.`);
  return { dir, leads: final.leads, meta };
}

async function cmdRun(args) {
  await cmdFind(args);
  if (!args.noVerify) await cmdVerify(args);
  await cmdBuild(args);
  await cmdPitch(args);
  if (!args.noShots) await cmdShots(args);

  const dir = outDir(args);
  const state = store.load(dir);
  store.writeDashboard(dir, state.leads, state);

  step('Done');
  const ready = state.leads.filter((l) => l.siteFile);
  ok(`${ready.length} sites built and pitched`);
  log(`\nOpen ${path.join(dir, 'index.html')} to work the list.`);
  return { dir, leads: state.leads, meta: state };
}

async function cmdExport(args) {
  const dir = outDir(args);
  const state = store.load(dir);
  const file = path.join(dir, 'leads.csv');
  fs.writeFileSync(file, store.toCsv(state.leads));
  ok(`Wrote ${file}`);
  return { dir, leads: state.leads, meta: state };
}

/* ------------------------------------------------------------------- help -- */

const HELP = `
website-lead-agent — find local businesses with no website, build them one, pitch it.

USAGE
  node bin/agent.js <command> [options]

COMMANDS
  find      Search OpenStreetMap for businesses with no website tag
  verify    Confirm with a live web search that they really have no site
  build     Generate a complete website for the best leads
  pitch     Write email, SMS, call script and a printable proposal
  shots     Screenshot each generated site (desktop + phone)
  run       find -> verify -> build -> pitch -> shots
  demo      Run the whole pipeline on bundled sample data (no network)
  export    Re-write leads.csv from the saved pipeline

COMMON OPTIONS
  --location "Springfield, IL"   Where to search (or "lat,lon")
  --radius 5000                  Search radius in metres (default 5000)
  --limit 60                     Max leads to keep (default 60)
  --category trades,salon        Filter by pack: trades, salon, restaurant, cafe,
                                 landscaping, auto, cleaning, dental, medical,
                                 wellness, fitness, pet, childcare, professional,
                                 lodging, retail, general
  --with-phone                   Only keep leads with a phone number
  --top 10                       How many leads to build sites for (default 10)
  --only <slug>                  Build/pitch a single lead
  --out ./leads-out              Output directory
  --no-verify / --no-shots       Skip a stage in "run"
  --headed                       Show the browser during screenshots

SELLER DETAILS (used in the pitch)
  --seller-name "Jane Doe"       --seller-business "Doe Web Studio"
  --seller-phone "(555) 555-0100" --seller-email you@example.com
  --seller-address "123 Main St, Springfield, IL 62701"
  --price 500                    Your one-time price (default 500)
  --seller seller.json           Or put all of the above in a JSON file
  --preview-base https://…       Public URL where previews are hosted
  --agency "Doe Web Studio"      Adds a "Site by …" credit in the footer

EXAMPLES
  node bin/agent.js demo
  node bin/agent.js find --location "Springfield, IL" --radius 8000 --with-phone
  node bin/agent.js run --location "Boise, ID" --category trades,auto --top 5 \\
      --seller-name "Jane Doe" --seller-phone "(208) 555-0142"

NOTES
  Data comes from OpenStreetMap (ODbL) and can be out of date — always confirm a
  business is open before calling. Generated sites are drafts: read them for any
  claim you cannot verify before showing an owner. Cold outreach is regulated;
  see COMPLIANCE.md before you send anything.
`;

const COMMANDS = {
  find: cmdFind,
  verify: cmdVerify,
  build: cmdBuild,
  pitch: cmdPitch,
  shots: cmdShots,
  run: cmdRun,
  demo: cmdDemo,
  export: cmdExport,
};

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const command = args._[0];

  if (!command || args.help || command === 'help') {
    log(HELP);
    return;
  }

  const handler = COMMANDS[command];
  if (!handler) {
    console.error(`Unknown command "${command}".\n${HELP}`);
    process.exitCode = 1;
    return;
  }

  await handler(args);
}

if (require.main === module) {
  main().catch((err) => {
    console.error(`\n[31mError:[0m ${err.message}`);
    process.exitCode = 1;
  });
}

module.exports = { parseArgs, COMMANDS, main };
