/**
 * Renders the qualified-lead list as a single self-contained HTML dashboard,
 * so a run can be reviewed (and worked through) without opening a spreadsheet.
 */

const { escapeHtml, formatPhone } = require('./util');

const STATUS_LABEL = {
  none: 'No website',
  broken: 'Site broken',
  parked: 'Parked domain',
  social_only: 'Social only',
  directory: 'Directory only',
  live_weak: 'Weak site',
  live: 'Has a site',
};

function row(lead) {
  const tel = lead.phoneE164 || lead.phone;
  return `
      <tr data-tier="${escapeHtml(lead.tier)}">
        <td class="score"><span class="tier tier--${escapeHtml(lead.tier)}">${escapeHtml(lead.score)}</span></td>
        <td>
          <strong>${escapeHtml(lead.name)}</strong>
          <div class="sub">${escapeHtml(lead.category || '—')}${lead.city ? ` · ${escapeHtml(lead.city)}` : ''}</div>
        </td>
        <td><span class="pill pill--${escapeHtml(lead.websiteStatus)}">${escapeHtml(STATUS_LABEL[lead.websiteStatus] || lead.websiteStatus)}</span><div class="sub">${escapeHtml(lead.websiteDetail || '')}</div></td>
        <td>${tel ? `<a href="tel:${escapeHtml(tel)}">${escapeHtml(formatPhone(lead.phone || tel))}</a>` : '<span class="sub">—</span>'}${lead.email ? `<div class="sub"><a href="mailto:${escapeHtml(lead.email)}">${escapeHtml(lead.email)}</a></div>` : ''}</td>
        <td class="sub">${lead.rating ? `${escapeHtml(lead.rating)}★ (${escapeHtml(lead.reviews || 0)})` : '—'}</td>
        <td>${lead.sitePath ? `<a href="${escapeHtml(lead.sitePath)}" target="_blank" rel="noopener">Demo</a>` : '<span class="sub">—</span>'}${lead.outreachPath ? ` · <a href="${escapeHtml(lead.outreachPath)}" target="_blank" rel="noopener">Pitch</a>` : ''}</td>
      </tr>`;
}

function renderReport(leads, meta = {}) {
  const counts = leads.reduce((acc, lead) => {
    acc[lead.websiteStatus] = (acc[lead.websiteStatus] || 0) + 1;
    return acc;
  }, {});
  const potential = leads.length * (Number(meta.price) || 500);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Prospecting run — ${escapeHtml(meta.niche || '')} in ${escapeHtml(meta.location || '')}</title>
<style>
  :root{--ink:#101828;--muted:#667085;--line:#e4e7ec;--brand:#1f4ed8;--bg:#f7f8fb}
  *{box-sizing:border-box}
  body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
  .wrap{max-width:1180px;margin:0 auto;padding:32px 20px 60px}
  h1{font-size:1.7rem;margin:0 0 6px;letter-spacing:-.02em}
  .meta{color:var(--muted);margin-bottom:26px}
  .stats{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));margin-bottom:28px}
  .stat{background:#fff;border:1px solid var(--line);border-radius:12px;padding:16px 18px}
  .stat b{display:block;font-size:1.7rem;letter-spacing:-.02em}
  .stat span{color:var(--muted);font-size:.85rem}
  table{width:100%;border-collapse:collapse;background:#fff;border:1px solid var(--line);border-radius:12px;overflow:hidden}
  th,td{text-align:left;padding:13px 14px;border-bottom:1px solid var(--line);vertical-align:top}
  th{background:#fbfcfe;font-size:.78rem;text-transform:uppercase;letter-spacing:.05em;color:var(--muted)}
  tr:last-child td{border-bottom:0}
  .sub{color:var(--muted);font-size:.84rem}
  .score{width:64px}
  .tier{display:inline-grid;place-items:center;width:40px;height:40px;border-radius:10px;font-weight:800;color:#fff}
  .tier--A{background:#15803d}.tier--B{background:#b45309}.tier--C{background:#64748b}
  .pill{display:inline-block;padding:3px 10px;border-radius:999px;font-size:.76rem;font-weight:700;background:#eef2ff;color:#3538cd}
  .pill--none{background:#fee4e2;color:#b42318}
  .pill--broken,.pill--parked{background:#fef0c7;color:#b54708}
  .pill--social_only,.pill--directory{background:#e0eaff;color:#1849a9}
  .pill--live_weak{background:#f2f4f7;color:#475467}
  a{color:var(--brand)}
  .note{margin-top:24px;padding:14px 16px;background:#fff;border:1px solid var(--line);border-left:3px solid var(--brand);border-radius:8px;color:var(--muted);font-size:.9rem}
  .scroll{overflow-x:auto}
</style>
</head>
<body>
<div class="wrap">
  <h1>${escapeHtml(meta.niche || 'Prospects')} — ${escapeHtml(meta.location || '')}</h1>
  <p class="meta">${escapeHtml(leads.length)} qualified leads · source: ${escapeHtml(meta.source || 'osm')} · ${escapeHtml(meta.scanned || 0)} businesses scanned · ${escapeHtml(new Date().toISOString().slice(0, 10))}</p>

  <div class="stats">
    <div class="stat"><b>${escapeHtml(leads.length)}</b><span>Qualified leads</span></div>
    <div class="stat"><b>${escapeHtml(leads.filter((l) => l.tier === 'A').length)}</b><span>Tier A (call first)</span></div>
    <div class="stat"><b>${escapeHtml(counts.none || 0)}</b><span>No website at all</span></div>
    <div class="stat"><b>$${escapeHtml(potential.toLocaleString())}</b><span>Pipeline at $${escapeHtml(meta.price || 500)} each</span></div>
  </div>

  <div class="scroll">
  <table>
    <thead><tr><th>Score</th><th>Business</th><th>Finding</th><th>Contact</th><th>Reviews</th><th>Assets</th></tr></thead>
    <tbody>${leads.map(row).join('')}</tbody>
  </table>
  </div>

  <p class="note">Every finding here was checked with a live HTTP request at run time, but
  directory data still goes stale. Confirm the gap yourself before you make contact, and
  check numbers against your local do-not-call rules before calling or texting.</p>
</div>
</body>
</html>
`;
}

module.exports = { renderReport, STATUS_LABEL };
