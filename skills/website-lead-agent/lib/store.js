'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { escapeHtml, mixHex } = require('./site');

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function statePath(dir) {
  return path.join(dir, 'leads.json');
}

function save(dir, leads, meta = {}) {
  ensureDir(dir);
  const payload = {
    generatedAt: new Date().toISOString(),
    ...meta,
    count: leads.length,
    leads,
  };
  fs.writeFileSync(statePath(dir), `${JSON.stringify(payload, null, 2)}\n`);
  return statePath(dir);
}

function load(dir) {
  const file = statePath(dir);
  if (!fs.existsSync(file)) {
    throw new Error(
      `No leads found at ${file}. Run "find" (or "demo") first.`,
    );
  }
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

const CSV_COLUMNS = [
  ['name', (l) => l.name],
  ['category', (l) => l.category],
  ['phone', (l) => l.phone],
  ['email', (l) => l.email],
  ['address', (l) => l.address && l.address.full],
  ['city', (l) => l.city],
  ['state', (l) => l.state],
  ['score', (l) => l.score],
  ['verification', (l) => l.verification && l.verification.status],
  ['social', (l) => (l.verification && l.verification.social || []).join(' ')],
  ['facebook', (l) => l.facebook],
  ['hours', (l) => l.hours && l.hours.raw],
  ['distance_m', (l) => l.distanceMeters],
  ['site_file', (l) => l.siteFile],
  ['outreach_file', (l) => l.outreachFile],
  ['osm', (l) => l.osmUrl],
];

function csvCell(value) {
  if (value == null) return '';
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function toCsv(leads) {
  const header = CSV_COLUMNS.map(([name]) => name).join(',');
  const rows = leads.map((lead) =>
    CSV_COLUMNS.map(([, get]) => csvCell(get(lead))).join(','),
  );
  return `${[header, ...rows].join('\n')}\n`;
}

const STATUS_STYLE = {
  'no-website': { label: 'No website', color: '#15803d' },
  'social-only': { label: 'Social only', color: '#0369a1' },
  'has-website': { label: 'Has a site — skip', color: '#b91c1c' },
  inconclusive: { label: 'Unconfirmed', color: '#a16207' },
  unverified: { label: 'Not checked', color: '#6b7280' },
};

/**
 * Writes a working dashboard: every lead, its contact details, why it scored
 * what it scored, and links to the site and outreach pack built for it.
 */
function writeDashboard(dir, leads, meta = {}) {
  ensureDir(dir);
  const ready = leads.filter((l) => l.siteFile);
  const skip = leads.filter(
    (l) => l.verification && l.verification.status === 'has-website',
  );
  const potentialValue = ready.length * (meta.price || 500);

  const rows = leads
    .map((lead) => {
      const status = (lead.verification && lead.verification.status) || 'unverified';
      const style = STATUS_STYLE[status] || STATUS_STYLE.unverified;
      const scoreColor =
        lead.score >= 70 ? '#15803d' : lead.score >= 45 ? '#a16207' : '#6b7280';

      const links = [
        lead.siteFile
          ? `<a href="${escapeHtml(lead.siteFile)}" target="_blank">Site</a>`
          : null,
        lead.proposalFile
          ? `<a href="${escapeHtml(lead.proposalFile)}" target="_blank">Proposal</a>`
          : null,
        lead.outreachFile
          ? `<a href="${escapeHtml(lead.outreachFile)}" target="_blank">Pitch</a>`
          : null,
        `<a href="${escapeHtml(lead.osmUrl)}" target="_blank">OSM</a>`,
      ]
        .filter(Boolean)
        .join(' · ');

      return `<tr>
      <td>
        <strong>${escapeHtml(lead.name)}</strong>
        <div class="sub">${escapeHtml(lead.category)}${lead.city ? ` · ${escapeHtml(lead.city)}` : ''}${
          lead.distanceMeters != null
            ? ` · ${(lead.distanceMeters / 1000).toFixed(1)} km`
            : ''
        }</div>
      </td>
      <td>
        ${lead.phone ? `<a href="tel:${escapeHtml(lead.phoneHref)}"><strong>${escapeHtml(lead.phone)}</strong></a>` : '<span class="sub">no phone</span>'}
        ${lead.email ? `<div class="sub"><a href="mailto:${escapeHtml(lead.email)}">${escapeHtml(lead.email)}</a></div>` : ''}
        ${lead.address && lead.address.full ? `<div class="sub">${escapeHtml(lead.address.full)}</div>` : ''}
      </td>
      <td><span class="chip" style="--c:${style.color}">${escapeHtml(style.label)}</span>
        ${lead.verification && lead.verification.note ? `<div class="sub">${escapeHtml(lead.verification.note)}</div>` : ''}
      </td>
      <td class="num"><span class="score" style="--c:${scoreColor}">${lead.score}</span></td>
      <td class="links">${links}</td>
    </tr>`;
    })
    .join('\n    ');

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Lead pipeline${meta.location ? ` — ${escapeHtml(meta.location)}` : ''}</title>
<style>
  :root { --ink:#111827; --muted:#6b7280; --line:#e5e7eb; --accent:#1f6feb; --bg:#f9fafb; }
  * { box-sizing: border-box; }
  body { margin:0; padding:2rem 1.25rem 4rem; background:var(--bg); color:var(--ink);
         font:15px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif; }
  .wrap { max-width:1120px; margin-inline:auto; }
  h1 { font-size:1.6rem; margin:0 0 .25rem; letter-spacing:-.02em; }
  .meta { color:var(--muted); font-size:.9rem; margin-bottom:1.75rem; }
  .stats { display:grid; gap:.85rem; grid-template-columns:repeat(2,1fr); margin-bottom:1.75rem; }
  .stat { background:#fff; border:1px solid var(--line); border-radius:12px; padding:1rem 1.15rem; }
  .stat b { display:block; font-size:1.7rem; letter-spacing:-.03em; }
  .stat span { color:var(--muted); font-size:.82rem; text-transform:uppercase; letter-spacing:.07em; }
  table { width:100%; border-collapse:collapse; background:#fff; border:1px solid var(--line);
          border-radius:12px; overflow:hidden; font-size:.92rem; }
  th { text-align:left; font-size:.74rem; text-transform:uppercase; letter-spacing:.08em;
       color:var(--muted); padding:.85rem 1rem; border-bottom:1px solid var(--line); background:#fcfcfd; }
  td { padding:.9rem 1rem; border-bottom:1px solid var(--line); vertical-align:top; }
  tr:last-child td { border-bottom:0; }
  .sub { color:var(--muted); font-size:.82rem; margin-top:.15rem; }
  .chip { display:inline-block; padding:.15rem .6rem; border-radius:999px; font-size:.76rem;
          font-weight:600; color:var(--c); background:color-mix(in srgb, var(--c) 12%, white);
          border:1px solid color-mix(in srgb, var(--c) 30%, white); }
  .score { font-weight:700; font-size:1.05rem; color:var(--c); }
  .num { text-align:right; }
  .links a { color:var(--accent); text-decoration:none; font-weight:600; font-size:.85rem; }
  .links a:hover { text-decoration:underline; }
  .note { margin-top:1.5rem; color:var(--muted); font-size:.85rem; max-width:70ch; }
  .scroll { overflow-x:auto; }
  @media (min-width:760px) { .stats { grid-template-columns:repeat(4,1fr); } }
</style>
</head>
<body>
<div class="wrap">
  <h1>Lead pipeline${meta.location ? ` — ${escapeHtml(meta.location)}` : ''}</h1>
  <p class="meta">
    ${leads.length} businesses reviewed${meta.radiusMeters ? ` within ${(meta.radiusMeters / 1000).toFixed(1)} km` : ''} ·
    generated ${escapeHtml(new Date().toLocaleString())} · source: OpenStreetMap
  </p>

  <div class="stats">
    <div class="stat"><b>${leads.length}</b><span>Leads found</span></div>
    <div class="stat"><b>${ready.length}</b><span>Sites built</span></div>
    <div class="stat"><b>${skip.length}</b><span>Already had a site</span></div>
    <div class="stat"><b>$${potentialValue.toLocaleString()}</b><span>Pipeline at $${meta.price || 500}</span></div>
  </div>

  <div class="scroll">
  <table>
    <thead>
      <tr><th>Business</th><th>Contact</th><th>Web presence</th><th class="num">Score</th><th>Files</th></tr>
    </thead>
    <tbody>
    ${rows}
    </tbody>
  </table>
  </div>

  <p class="note">
    Contact details come from the public OpenStreetMap record and may be out of date — confirm
    the business is open before you call. Every generated site is a draft: review it for any
    claim you cannot verify before showing it to the owner.
  </p>
</div>
</body>
</html>
`;

  const file = path.join(dir, 'index.html');
  fs.writeFileSync(file, html);
  return file;
}

module.exports = { save, load, toCsv, writeDashboard, ensureDir, statePath, mixHex };
