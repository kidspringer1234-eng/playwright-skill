'use strict';

/**
 * Renders a complete, self-contained website for a lead.
 *
 * Two rules govern what goes on the page:
 *  1. Nothing is invented about the business. Every hard fact (name, phone,
 *     address, hours) comes from the source record; everything else is generic
 *     category copy the owner can edit.
 *  2. No external requests. One HTML file, no CDN, no web fonts, no tracking —
 *     so it runs from a USB stick, Netlify drop, or any cheap host.
 */

const { resolvePack } = require('./categories');
const { icon } = require('./icons');

const SERIF_PACKS = new Set([
  'salon',
  'restaurant',
  'cafe',
  'wellness',
  'lodging',
  'professional',
]);

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Makes text safe to sit inside an HTML comment (no tags, no `--` sequences). */
function commentSafe(value) {
  return escapeHtml(value).replace(/-{2,}/g, '-');
}

/** Initials for the wordmark: "Rosa's Hair Studio" -> "RH". */
function monogram(name) {
  const words = String(name)
    .replace(/[^A-Za-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return '••';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

function mixHex(hex, target, amount) {
  const parse = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [r1, g1, b1] = parse(hex);
  const [r2, g2, b2] = parse(target);
  const blend = (a, b) => Math.round(a + (b - a) * amount);
  const toHex = (v) => v.toString(16).padStart(2, '0');
  return `#${toHex(blend(r1, r2))}${toHex(blend(g1, g2))}${toHex(blend(b1, b2))}`;
}

function buildJsonLd(lead, pack) {
  const data = {
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    name: lead.name,
    description: `${lead.name} — ${pack.label} in ${lead.city || 'the local area'}.`,
  };

  if (lead.phoneHref) data.telephone = lead.phoneHref;
  if (lead.email) data.email = lead.email;

  if (lead.address && (lead.address.line1 || lead.address.city)) {
    data.address = {
      '@type': 'PostalAddress',
      streetAddress: lead.address.line1 || undefined,
      addressLocality: lead.address.city || undefined,
      addressRegion: lead.address.state || undefined,
      postalCode: lead.address.postcode || undefined,
    };
  }

  if (lead.lat && lead.lon) {
    data.geo = { '@type': 'GeoCoordinates', latitude: lead.lat, longitude: lead.lon };
  }

  if (lead.hours && lead.hours.parsed && lead.hours.raw) {
    data.openingHours = lead.hours.raw
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
  }

  // A business name containing "</script>" would otherwise break straight out of
  // the JSON-LD block and into the document.
  return JSON.stringify(data, null, 2)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

function renderHours(lead) {
  if (lead.hours && lead.hours.rows.length) {
    return lead.hours.rows
      .map(
        (row) =>
          `<div class="hours-row"><span class="hours-day">${escapeHtml(row.days)}</span>` +
          `<span class="hours-time">${escapeHtml(row.time)}</span></div>`,
      )
      .join('\n          ');
  }
  if (lead.hours && lead.hours.raw) {
    return `<div class="hours-row"><span class="hours-day">Hours</span><span class="hours-time">${escapeHtml(lead.hours.raw)}</span></div>`;
  }
  return (
    '<div class="hours-row"><span class="hours-day">Hours</span>' +
    '<span class="hours-time">Call for current hours</span></div>\n' +
    '          <!-- TODO (owner): replace with your real opening hours. -->'
  );
}

function renderServices(pack) {
  return pack.services
    .map(
      (service) => `<article class="card">
            <span class="card-icon">${icon(service.icon, 22)}</span>
            <h3>${escapeHtml(service.title)}</h3>
            <p>${escapeHtml(service.desc)}</p>
          </article>`,
    )
    .join('\n          ');
}

function renderFaq(pack) {
  return pack.faq
    .map(
      (item) => `<details class="faq-item">
            <summary>${escapeHtml(item.q)}</summary>
            <p>${escapeHtml(item.a)}</p>
          </details>`,
    )
    .join('\n          ');
}

/**
 * @param {object} lead      Normalized lead record.
 * @param {object} [options] `agency` and `agencyUrl` brand the footer credit.
 * @returns {string} Complete HTML document.
 */
function renderSite(lead, options = {}) {
  const pack = resolvePack(lead.tags || {});
  const city = lead.city || 'your neighbourhood';
  const accent = pack.palette.accent;
  const accentDark = mixHex(accent, '#000000', 0.25);
  const accentSoft = mixHex(accent, '#ffffff', 0.88);
  const year = new Date().getFullYear();
  const headingFont = SERIF_PACKS.has(pack.key)
    ? `ui-serif, Georgia, Cambria, "Times New Roman", serif`
    : `system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`;

  const phoneBlock = lead.phoneHref
    ? `<a class="btn btn-primary" href="tel:${escapeHtml(lead.phoneHref)}">${icon('phone', 18)}<span>${escapeHtml(lead.phone)}</span></a>`
    : `<a class="btn btn-primary" href="#contact">${icon('mail', 18)}<span>Contact us</span></a>`;

  const description = `${lead.name} — ${pack.label.toLowerCase()} in ${city}.${lead.phone ? ` Call ${lead.phone}.` : ''}`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(lead.name)} | ${escapeHtml(pack.label)} in ${escapeHtml(city)}</title>
<meta name="description" content="${escapeHtml(description)}">
<meta property="og:title" content="${escapeHtml(lead.name)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:type" content="website">
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="${accent}"/><text x="16" y="22" font-family="system-ui,sans-serif" font-size="15" font-weight="700" fill="#fff" text-anchor="middle">${monogram(lead.name)}</text></svg>`,
  )}">
<script type="application/ld+json">
${buildJsonLd(lead, pack)}
</script>
<style>
  :root {
    --accent: ${accent};
    --accent-dark: ${accentDark};
    --accent-soft: ${accentSoft};
    --tint: ${pack.palette.tint};
    --ink: ${pack.palette.ink};
    --muted: ${mixHex(pack.palette.ink, '#ffffff', 0.45)};
    --line: ${mixHex(pack.palette.ink, '#ffffff', 0.87)};
    --bg: #ffffff;
    --radius: 14px;
    --shadow: 0 1px 2px rgba(16,24,40,.05), 0 12px 32px -12px rgba(16,24,40,.18);
    --heading: ${headingFont};
    --body: system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  }
  * { box-sizing: border-box; }
  html { scroll-behavior: smooth; }
  body {
    margin: 0;
    font-family: var(--body);
    color: var(--ink);
    background: var(--bg);
    line-height: 1.65;
    -webkit-font-smoothing: antialiased;
  }
  h1, h2, h3 { font-family: var(--heading); line-height: 1.15; margin: 0 0 .5em; letter-spacing: -.02em; }
  h1 { font-size: clamp(2.1rem, 5.5vw, 3.6rem); }
  h2 { font-size: clamp(1.6rem, 3.4vw, 2.35rem); }
  h3 { font-size: 1.12rem; letter-spacing: -.01em; }
  p { margin: 0 0 1rem; }
  a { color: var(--accent-dark); }
  .wrap { width: min(1120px, 100% - 2.5rem); margin-inline: auto; }
  section { padding: clamp(3.5rem, 8vw, 6rem) 0; }
  .eyebrow {
    text-transform: uppercase; letter-spacing: .14em; font-size: .74rem;
    font-weight: 700; color: var(--accent-dark); margin-bottom: .9rem; font-family: var(--body);
  }
  .lede { font-size: 1.12rem; color: var(--muted); max-width: 60ch; }

  /* ---------- header ---------- */
  header {
    position: sticky; top: 0; z-index: 50; background: rgba(255,255,255,.92);
    backdrop-filter: blur(10px); border-bottom: 1px solid var(--line);
  }
  .bar { display: flex; align-items: center; gap: 1.25rem; padding: .85rem 0; }
  .brand { display: flex; align-items: center; gap: .7rem; text-decoration: none; color: var(--ink); margin-right: auto; }
  .mark {
    width: 40px; height: 40px; border-radius: 11px; flex: none;
    background: linear-gradient(140deg, var(--accent), var(--accent-dark));
    color: #fff; display: grid; place-items: center; font-weight: 700; font-size: .95rem; letter-spacing: .02em;
  }
  .brand-name {
    display: block; font-family: var(--heading); font-weight: 700; font-size: 1.06rem; line-height: 1.25;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: min(52vw, 22rem);
  }
  .brand-sub { display: block; font-size: .74rem; color: var(--muted); letter-spacing: .04em; text-transform: uppercase; }
  nav { display: none; gap: 1.6rem; }
  nav a { color: var(--muted); text-decoration: none; font-size: .93rem; font-weight: 500; }
  nav a:hover { color: var(--accent-dark); }

  .btn {
    display: inline-flex; align-items: center; justify-content: center; gap: .5rem;
    padding: .72rem 1.15rem; border-radius: 999px; font-weight: 600; font-size: .95rem;
    text-decoration: none; border: 1px solid transparent; cursor: pointer; white-space: nowrap;
    transition: transform .12s ease, box-shadow .12s ease, background .12s ease;
  }
  .btn-primary { background: var(--accent); color: #fff; box-shadow: 0 8px 20px -10px var(--accent); }
  .btn-primary:hover { background: var(--accent-dark); transform: translateY(-1px); }
  .btn-ghost { border-color: var(--line); color: var(--ink); background: #fff; }
  .btn-ghost:hover { border-color: var(--accent); color: var(--accent-dark); }
  .btn-lg { padding: .95rem 1.6rem; font-size: 1rem; }

  /* ---------- hero ---------- */
  .hero { background: linear-gradient(180deg, var(--tint), #fff 78%); border-bottom: 1px solid var(--line); }
  .hero-grid { display: grid; gap: 2.5rem; align-items: center; }
  .hero-actions { display: flex; flex-wrap: wrap; gap: .75rem; margin-top: 1.75rem; }
  .hero-meta { display: flex; flex-wrap: wrap; gap: 1.25rem; margin-top: 1.9rem; font-size: .9rem; color: var(--muted); }
  .hero-meta span { display: inline-flex; align-items: center; gap: .45rem; }
  .hero-meta svg { color: var(--accent); }

  /* Image slot: an intentional-looking panel until the owner supplies photos. */
  .photo-slot {
    position: relative; aspect-ratio: 4 / 3; border-radius: 20px; overflow: hidden;
    background: linear-gradient(150deg, var(--accent-soft), var(--tint));
    border: 1px solid var(--line); display: grid; place-items: center; box-shadow: var(--shadow);
  }
  .photo-slot .mark { width: 78px; height: 78px; border-radius: 22px; font-size: 1.7rem; }
  .photo-slot small {
    position: absolute; bottom: .85rem; left: 0; right: 0; text-align: center;
    font-size: .72rem; color: var(--muted); letter-spacing: .06em; text-transform: uppercase;
  }

  /* ---------- trust strip ---------- */
  .strip { background: var(--ink); color: #fff; padding: 1.4rem 0; }
  .strip-grid { display: grid; gap: 1rem; grid-template-columns: repeat(2, 1fr); }
  .strip-item { display: flex; align-items: center; gap: .65rem; font-size: .92rem; }
  .strip-item svg { color: #fff; opacity: .75; flex: none; }

  /* ---------- cards ---------- */
  .grid { display: grid; gap: 1.15rem; grid-template-columns: 1fr; }
  .card {
    background: #fff; border: 1px solid var(--line); border-radius: var(--radius);
    padding: 1.5rem; transition: border-color .15s ease, transform .15s ease, box-shadow .15s ease;
  }
  .card:hover { border-color: var(--accent); transform: translateY(-2px); box-shadow: var(--shadow); }
  .card-icon {
    display: inline-grid; place-items: center; width: 44px; height: 44px; border-radius: 12px;
    background: var(--accent-soft); color: var(--accent-dark); margin-bottom: 1rem;
  }
  .card p { margin: 0; color: var(--muted); font-size: .95rem; }

  /* ---------- split sections ---------- */
  .split { display: grid; gap: 2.5rem; }
  .panel { background: var(--tint); border-radius: 20px; padding: clamp(1.5rem, 4vw, 2.5rem); border: 1px solid var(--line); }
  .hours-row { display: flex; justify-content: space-between; gap: 1rem; padding: .7rem 0; border-bottom: 1px dashed var(--line); font-size: .95rem; }
  .hours-row:last-child { border-bottom: 0; }
  .hours-day { font-weight: 600; }
  .hours-time { color: var(--muted); text-align: right; }
  .contact-line { display: flex; align-items: flex-start; gap: .8rem; padding: .8rem 0; }
  .contact-line svg { color: var(--accent); flex: none; margin-top: .2rem; }
  .contact-line a { text-decoration: none; font-weight: 600; }
  .contact-line span { display: block; font-size: .8rem; color: var(--muted); text-transform: uppercase; letter-spacing: .08em; }

  /* ---------- faq ---------- */
  .faq-item { border-bottom: 1px solid var(--line); padding: 1.05rem 0; }
  .faq-item summary { cursor: pointer; font-weight: 600; list-style: none; display: flex; justify-content: space-between; gap: 1rem; }
  .faq-item summary::-webkit-details-marker { display: none; }
  .faq-item summary::after { content: '+'; color: var(--accent); font-size: 1.3rem; line-height: 1; }
  .faq-item[open] summary::after { content: '–'; }
  .faq-item p { margin: .75rem 0 0; color: var(--muted); }

  /* ---------- cta + footer ---------- */
  .cta {
    background: linear-gradient(135deg, var(--accent), var(--accent-dark));
    color: #fff; border-radius: 24px; padding: clamp(2rem, 6vw, 3.5rem); text-align: center;
  }
  .cta h2 { color: #fff; }
  .cta p { color: rgba(255,255,255,.86); max-width: 52ch; margin-inline: auto; }
  .cta .btn-primary { background: #fff; color: var(--accent-dark); box-shadow: none; }
  .cta .btn-primary:hover { background: rgba(255,255,255,.9); }
  .cta .btn-ghost { background: transparent; border-color: rgba(255,255,255,.5); color: #fff; }
  .cta .btn-ghost:hover { border-color: #fff; color: #fff; }

  footer { border-top: 1px solid var(--line); padding: 2.5rem 0 6rem; font-size: .88rem; color: var(--muted); }
  .footer-grid { display: flex; flex-wrap: wrap; gap: 1rem; justify-content: space-between; align-items: center; }

  /* Persistent tap-to-call bar: the single highest-converting element on a
     local business site, and the one small shops always lack. */
  .callbar {
    position: fixed; inset: auto 0 0 0; z-index: 60; display: flex; gap: .6rem;
    padding: .6rem .9rem calc(.6rem + env(safe-area-inset-bottom));
    background: rgba(255,255,255,.96); border-top: 1px solid var(--line); backdrop-filter: blur(10px);
  }
  .callbar .btn { flex: 1; }

  /* On a phone the sticky bottom bar already carries the call action, so the
     header button collapses to its icon rather than fighting the business name. */
  @media (max-width: 559px) {
    header .bar > .btn { padding: .7rem; }
    header .bar > .btn span { display: none; }
    .brand-sub { display: none; }
    .hero-actions .btn { flex: 1 1 100%; }
  }
  @media (min-width: 720px) {
    .grid { grid-template-columns: repeat(2, 1fr); }
    .strip-grid { grid-template-columns: repeat(4, 1fr); }
    .split { grid-template-columns: 1fr 1fr; align-items: start; }
  }
  @media (min-width: 960px) {
    nav { display: flex; }
    .grid { grid-template-columns: repeat(3, 1fr); }
    .hero-grid { grid-template-columns: 1.15fr .85fr; }
    .callbar { display: none; }
    footer { padding-bottom: 2.5rem; }
  }
  @media (prefers-reduced-motion: reduce) {
    html { scroll-behavior: auto; }
    .card:hover, .btn:hover { transform: none; }
  }
  @media print { header, .callbar, .cta { display: none; } }
</style>
</head>
<body>

<!--
  ${commentSafe(lead.name)} — draft website
  ------------------------------------------------------------------
  Facts below (name, phone, address, hours) came from the public
  OpenStreetMap record and should be confirmed with the owner.
  All descriptive copy is generic starter text: review every claim
  before this goes live, especially licensing, insurance and
  guarantees. Photo slots are marked with .photo-slot — swap each for
  an <img> once real photos exist.
-->

<header>
  <div class="wrap bar">
    <a class="brand" href="#top">
      <span class="mark">${escapeHtml(monogram(lead.name))}</span>
      <span>
        <span class="brand-name">${escapeHtml(lead.name)}</span>
        <span class="brand-sub">${escapeHtml(city)}</span>
      </span>
    </a>
    <nav>
      <a href="#services">Services</a>
      <a href="#about">About</a>
      <a href="#visit">Hours &amp; Location</a>
      <a href="#contact">Contact</a>
    </nav>
    ${phoneBlock}
  </div>
</header>

<main id="top">
  <section class="hero">
    <div class="wrap hero-grid">
      <div>
        <p class="eyebrow">${escapeHtml(pack.kicker)}${lead.city ? ` · ${escapeHtml(lead.city)}` : ''}</p>
        <h1>${escapeHtml(pack.headline(lead.name, city))}</h1>
        <p class="lede">${escapeHtml(pack.sub(lead.name, city))}</p>
        <div class="hero-actions">
          ${phoneBlock.replace('btn btn-primary', 'btn btn-primary btn-lg')}
          <a class="btn btn-ghost btn-lg" href="#services">See what we do</a>
        </div>
        <div class="hero-meta">
          ${lead.address && lead.address.full ? `<span>${icon('pin', 16)}${escapeHtml(lead.address.full)}</span>` : ''}
          ${lead.hours && lead.hours.rows.length ? `<span>${icon('clock', 16)}${escapeHtml(lead.hours.rows[0].days)}: ${escapeHtml(lead.hours.rows[0].time)}</span>` : ''}
          <span>${icon('users', 16)}Locally owned</span>
        </div>
      </div>
      <div class="photo-slot">
        <span class="mark">${escapeHtml(monogram(lead.name))}</span>
        <small>Photo goes here</small>
      </div>
    </div>
  </section>

  <div class="strip">
    <div class="wrap strip-grid">
      <div class="strip-item">${icon('pin', 18)}<span>Serving ${escapeHtml(city)}</span></div>
      <div class="strip-item">${icon('phone', 18)}<span>${escapeHtml(lead.phone || 'Reach a real person')}</span></div>
      <div class="strip-item">${icon('clock', 18)}<span>Straight answers, fast</span></div>
      <div class="strip-item">${icon('users', 18)}<span>Independent &amp; local</span></div>
    </div>
  </div>

  <section id="services">
    <div class="wrap">
      <p class="eyebrow">What we do</p>
      <h2>Services</h2>
      <p class="lede" style="margin-bottom:2.25rem">Not seeing what you need? Call and ask — the list below is where most people start.</p>
      <div class="grid">
          ${renderServices(pack)}
      </div>
    </div>
  </section>

  <section id="about" style="background:var(--tint);border-block:1px solid var(--line)">
    <div class="wrap split">
      <div>
        <p class="eyebrow">About us</p>
        <h2>Why people call ${escapeHtml(lead.name)}</h2>
        <p class="lede">
          We are a local, independently run ${escapeHtml(pack.label.toLowerCase())} business serving ${escapeHtml(city)} and the surrounding area.
          No call centre, no runaround — you talk to the people doing the work.
        </p>
        <p class="lede">
          <!-- TODO (owner): replace this paragraph with your own story — how long
               you have been in business, who runs it, and what you are known for. -->
          Tell us what you need and we will give you a straight answer about what it takes,
          what it costs and when we can get to it.
        </p>
        <div class="hero-actions">
          ${phoneBlock}
          ${lead.directionsUrl ? `<a class="btn btn-ghost" href="${escapeHtml(lead.directionsUrl)}" target="_blank" rel="noopener">${icon('pin', 18)}<span>Get directions</span></a>` : ''}
        </div>
      </div>
      <div class="photo-slot">
        <span class="mark">${escapeHtml(monogram(lead.name))}</span>
        <small>Team or storefront photo</small>
      </div>
    </div>
  </section>

  <section id="visit">
    <div class="wrap split">
      <div class="panel">
        <p class="eyebrow">${icon('clock', 14)} Hours</p>
        <h2 style="font-size:1.5rem">When we are open</h2>
        <div>
          ${renderHours(lead)}
        </div>
      </div>
      <div class="panel">
        <p class="eyebrow">${icon('pin', 14)} Find us</p>
        <h2 style="font-size:1.5rem">Location &amp; contact</h2>
        ${
          lead.address && lead.address.full
            ? `<div class="contact-line">${icon('pin', 20)}<div><span>Address</span>${escapeHtml(lead.address.full)}</div></div>`
            : ''
        }
        ${
          lead.phone
            ? `<div class="contact-line">${icon('phone', 20)}<div><span>Phone</span><a href="tel:${escapeHtml(lead.phoneHref)}">${escapeHtml(lead.phone)}</a></div></div>`
            : ''
        }
        ${
          lead.email
            ? `<div class="contact-line">${icon('mail', 20)}<div><span>Email</span><a href="mailto:${escapeHtml(lead.email)}">${escapeHtml(lead.email)}</a></div></div>`
            : ''
        }
        ${
          lead.directionsUrl
            ? `<div class="hero-actions"><a class="btn btn-ghost" href="${escapeHtml(lead.directionsUrl)}" target="_blank" rel="noopener">${icon('globe', 18)}<span>Open in Maps</span></a></div>`
            : ''
        }
      </div>
    </div>
  </section>

  <section id="faq" style="background:var(--tint);border-block:1px solid var(--line)">
    <div class="wrap split">
      <div>
        <p class="eyebrow">Common questions</p>
        <h2>Before you call</h2>
        <p class="lede">Anything not covered here, just ask when you ring.</p>
      </div>
      <div>
          ${renderFaq(pack)}
      </div>
      <!-- TODO (owner): add a "Reviews" section here once you have real customer
           quotes with permission to publish them. Do not use placeholder reviews. -->
    </div>
  </section>

  <section id="contact">
    <div class="wrap">
      <div class="cta">
        <h2>${escapeHtml(pack.cta)}</h2>
        <p>${lead.phone ? `Call ${escapeHtml(lead.phone)} and talk to someone who can actually help.` : 'Send us a message and we will get right back to you.'}</p>
        <div class="hero-actions" style="justify-content:center">
          ${phoneBlock.replace('btn btn-primary', 'btn btn-primary btn-lg')}
          ${lead.email ? `<a class="btn btn-ghost btn-lg" href="mailto:${escapeHtml(lead.email)}">${icon('mail', 18)}<span>Email us</span></a>` : ''}
        </div>
      </div>
    </div>
  </section>
</main>

<footer>
  <div class="wrap footer-grid">
    <div>
      <strong>${escapeHtml(lead.name)}</strong>${lead.address && lead.address.full ? ` · ${escapeHtml(lead.address.full)}` : ''}<br>
      &copy; ${year} ${escapeHtml(lead.name)}. All rights reserved.
    </div>
    <div>
      ${lead.phone ? `<a href="tel:${escapeHtml(lead.phoneHref)}">${escapeHtml(lead.phone)}</a>` : ''}
      ${options.agency ? ` · Site by ${options.agencyUrl ? `<a href="${escapeHtml(options.agencyUrl)}">${escapeHtml(options.agency)}</a>` : escapeHtml(options.agency)}` : ''}
    </div>
  </div>
</footer>

<div class="callbar">
  ${phoneBlock}
  <a class="btn btn-ghost" href="#visit">${icon('pin', 18)}<span>Hours</span></a>
</div>

</body>
</html>
`;
}

module.exports = { renderSite, monogram, escapeHtml, commentSafe, mixHex };
