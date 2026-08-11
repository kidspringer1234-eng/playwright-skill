// site.js — generate a complete, self-contained small-business website.
//
// Output is ONE .html file with inlined CSS, JS and SVG. No CDNs, no build
// step, no external requests. That means it opens from disk, screenshots
// cleanly, scores well on performance, and can be dropped on any host
// (Netlify, Cloudflare Pages, GitHub Pages, or the client's existing cPanel).

const { copyFor } = require('./copy');

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const slugify = (s) =>
  String(s)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);

const telHref = (phone) => (phone ? `tel:${String(phone).replace(/[^\d+]/g, '')}` : null);

const DAYS = { Mo: 'Monday', Tu: 'Tuesday', We: 'Wednesday', Th: 'Thursday', Fr: 'Friday', Sa: 'Saturday', Su: 'Sunday' };

/**
 * Expand an OSM opening_hours string into readable rows.
 * Handles the common shapes ("Mo-Fr 08:00-17:00; Sa 09:00-13:00"); anything
 * exotic is passed through verbatim rather than guessed at.
 */
function parseHours(oh) {
  if (!oh) return [];
  if (/^24\/7$/i.test(oh.trim())) return [{ days: 'Every day', time: 'Open 24 hours' }];
  return oh
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const m = part.match(/^([A-Za-z,\-]+)\s+(.+)$/);
      if (!m) return { days: part, time: '' };
      const [, daySpec, time] = m;
      const days = daySpec
        .split(',')
        .map((d) => d.split('-').map((x) => DAYS[x] || x).join(' – '))
        .join(', ');
      return { days, time: time === 'off' ? 'Closed' : time };
    });
}

/** OSM opening_hours -> schema.org openingHours strings (best effort). */
function schemaHours(oh) {
  if (!oh || /24\/7/.test(oh)) return oh ? ['Mo-Su 00:00-24:00'] : [];
  return oh.split(';').map((s) => s.trim()).filter((s) => s && !/off/i.test(s));
}

const ICONS = {
  phone: 'M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.2.4 2.4.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.4 0 .8-.2 1l-2.3 2.2z',
  pin: 'M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z',
  clock: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 10.6V6h-2v7.4l5.3 3.2 1-1.7-4.3-2.3z',
  check: 'M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z',
  mail: 'M20 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zm0 4-8 5-8-5V6l8 5 8-5v2z',
  star: 'M12 17.3 6.2 21l1.6-6.7-5.2-4.5 6.9-.6L12 2.5l2.5 6.7 6.9.6-5.2 4.5L17.8 21z',
  shield: 'M12 2 4 5v6c0 5 3.4 9.7 8 11 4.6-1.3 8-6 8-11V5l-8-3zm-1 14-4-4 1.4-1.4L11 13.2l4.6-4.6L17 10l-6 6z',
};

const icon = (name, size = 24) =>
  `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;

/**
 * Build the site.
 * @param {object} p prospect record
 * @param {object} opts {production:boolean, formEndpoint:string, agency:{name,phone,email}}
 * @returns {{slug:string, html:string, title:string}}
 */
function buildSite(p, opts = {}) {
  const production = !!opts.production;
  const agency = opts.agency || {};

  const area =
    p.address.city ||
    (p.address.state ? p.address.state : null) ||
    opts.area ||
    'your area';
  const label = p.categoryLabel;
  const labelLower = label.toLowerCase();
  const foodWord = p.cuisine ? p.cuisine.split(';')[0].replace(/_/g, ' ') + ' food' : 'food';
  const hoursRows = parseHours(p.hours);
  const hoursText = hoursRows.map((h) => `${h.days} ${h.time}`).join('; ');

  const ctx = { name: p.name, label, labelLower, area, phoneDisplay: p.phone, hoursText, foodWord };
  const c = copyFor(p.category, ctx);
  const pal = c.palette;

  const tel = telHref(p.phone);
  const addressLine = [p.address.street, p.address.city, p.address.state, p.address.postcode]
    .filter(Boolean)
    .join(', ');
  const slug = slugify(p.name) || slugify(p.id);
  const title = `${p.name} | ${label} in ${area}`;
  const metaDesc = `${p.name} — ${labelLower} serving ${area}.${p.phone ? ` Call ${p.phone} for a free quote.` : ''} Fast, local, and reliable.`.slice(0, 158);

  const initials = p.name
    .split(/\s+/)
    .filter((w) => /[a-z0-9]/i.test(w))
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');

  const favicon =
    'data:image/svg+xml,' +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="${pal.primary}"/><text x="32" y="43" font-family="system-ui,sans-serif" font-size="30" font-weight="700" fill="#fff" text-anchor="middle">${esc(initials)}</text></svg>`
    );

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    name: p.name,
    description: metaDesc,
    ...(p.phone ? { telephone: p.phone } : {}),
    ...(p.email ? { email: p.email } : {}),
    ...(addressLine
      ? {
          address: {
            '@type': 'PostalAddress',
            ...(p.address.street ? { streetAddress: p.address.street } : {}),
            ...(p.address.city ? { addressLocality: p.address.city } : {}),
            ...(p.address.state ? { addressRegion: p.address.state } : {}),
            ...(p.address.postcode ? { postalCode: p.address.postcode } : {}),
          },
        }
      : {}),
    ...(p.lat ? { geo: { '@type': 'GeoCoordinates', latitude: p.lat, longitude: p.lon } } : {}),
    ...(schemaHours(p.hours).length ? { openingHours: schemaHours(p.hours) } : {}),
    areaServed: area,
    ...(p.social.facebook ? { sameAs: [p.social.facebook] } : {}),
  };

  // JSON.stringify does not escape angle brackets, so a business name
  // containing "</script>" would break out of the tag. Escape them.
  const jsonLdSafe = JSON.stringify(jsonLd)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');

  const mapEmbed = p.lat
    ? `https://www.openstreetmap.org/export/embed.html?bbox=${p.lon - 0.006}%2C${p.lat - 0.004}%2C${p.lon + 0.006}%2C${p.lat + 0.004}&layer=mapnik&marker=${p.lat}%2C${p.lon}`
    : null;

  const banner = production
    ? ''
    : `<div class="preview-bar" role="note">
      <strong>Unofficial preview</strong> built for ${esc(p.name)} by ${esc(agency.name || '[YOUR BUSINESS NAME]')}<span class="pv-more"> — not affiliated with or endorsed by them${agency.phone ? `. Call ${esc(agency.phone)} to claim it` : ''}</span>.
    </div>`;

  const formAction = opts.formEndpoint || '';
  const formNote = opts.formEndpoint
    ? ''
    : `<p class="form-note">Form delivery is not wired up yet — set a Formspree/Basin endpoint, or the form falls back to opening the visitor's email app.</p>`;

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(metaDesc)}">
<link rel="icon" href="${favicon}">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(metaDesc)}">
<meta name="theme-color" content="${pal.primary}">
<script type="application/ld+json">${jsonLdSafe}</script>
<style>
*,*::before,*::after{box-sizing:border-box}
:root{
  --primary:${pal.primary};--dark:${pal.dark};--accent:${pal.accent};--tint:${pal.tint};
  --ink:#111827;--body:#4b5563;--line:#e5e7eb;--white:#fff;
  --wrap:1120px;--r:14px;--shadow:0 8px 30px rgba(15,23,42,.08);
  --font:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;
}
html{scroll-behavior:smooth}
body{margin:0;font-family:var(--font);color:var(--body);background:var(--white);line-height:1.65;-webkit-font-smoothing:antialiased}
h1,h2,h3{color:var(--ink);line-height:1.2;margin:0 0 .5em;font-weight:800;letter-spacing:-.02em}
h1{font-size:clamp(2rem,5vw,3.4rem)}
h2{font-size:clamp(1.6rem,3.4vw,2.4rem)}
h3{font-size:1.18rem;font-weight:700}
p{margin:0 0 1rem}
a{color:var(--primary)}
img{max-width:100%;display:block}
.ic{vertical-align:middle;flex:none}
.wrap{max-width:var(--wrap);margin:0 auto;padding:0 20px}
.section{padding:clamp(48px,7vw,88px) 0}
.section--tint{background:var(--tint)}
.eyebrow{text-transform:uppercase;letter-spacing:.14em;font-size:.78rem;font-weight:700;color:var(--primary);margin:0 0 .6rem}
.lead{font-size:1.1rem;max-width:64ch}
.center{text-align:center}
.center .lead{margin-inline:auto}
:focus-visible{outline:3px solid var(--accent);outline-offset:3px;border-radius:4px}
.skip{position:absolute;left:-9999px;top:0;background:var(--ink);color:#fff;padding:12px 18px;z-index:200}
.skip:focus{left:8px;top:8px}
/* preview */
.preview-bar{background:#111827;color:#f3f4f6;font-size:.85rem;line-height:1.4;padding:9px 16px;text-align:center}
.preview-bar strong{color:#fbbf24}
@media(max-width:640px){.preview-bar{font-size:.72rem;padding:7px 12px}.preview-bar .pv-more{display:none}}
/* header */
.topbar{background:var(--dark);color:#dbeafe;font-size:.85rem}
.topbar .wrap{display:flex;gap:18px;flex-wrap:wrap;justify-content:center;align-items:center;padding-block:8px}
.topbar span{display:inline-flex;gap:7px;align-items:center}
@media(max-width:640px){.topbar .tb-secondary{display:none}}
header.site{position:sticky;top:0;z-index:100;background:rgba(255,255,255,.96);backdrop-filter:blur(8px);border-bottom:1px solid var(--line)}
header.site .wrap{display:flex;align-items:center;gap:16px;min-height:72px}
.brand{display:flex;align-items:center;gap:11px;font-weight:800;color:var(--ink);text-decoration:none;font-size:1.06rem;line-height:1.2}
.brand .mark{width:40px;height:40px;border-radius:10px;background:var(--primary);color:#fff;display:grid;place-items:center;font-size:.95rem;flex:none}
nav.main{margin-left:auto;display:flex;gap:26px}
nav.main a{color:var(--ink);text-decoration:none;font-weight:600;font-size:.95rem}
nav.main a:hover{color:var(--primary)}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:9px;background:var(--primary);color:#fff;text-decoration:none;font-weight:700;padding:13px 22px;border-radius:var(--r);border:0;cursor:pointer;font-size:1rem;font-family:inherit;transition:transform .12s ease,filter .12s ease}
.btn:hover{filter:brightness(1.08);transform:translateY(-1px)}
.btn--ghost{background:transparent;color:var(--ink);border:2px solid var(--line)}
.btn--accent{background:var(--accent);color:#111}
.btn--lg{padding:16px 30px;font-size:1.06rem}
.btn--block{width:100%}
.header-cta{display:none}
@media(min-width:900px){.header-cta{display:inline-flex}}
@media(max-width:899px){nav.main{display:none}}
/* hero */
.hero{background:linear-gradient(140deg,var(--dark),var(--primary));color:#fff;position:relative;overflow:hidden}
.hero::after{content:"";position:absolute;inset:auto -10% -45% 55%;height:70%;background:rgba(255,255,255,.06);transform:rotate(-8deg)}
.hero .wrap{position:relative;z-index:1;padding-block:clamp(56px,9vw,104px);max-width:900px}
.hero h1{color:#fff}
.hero .kicker{display:inline-block;background:rgba(255,255,255,.16);border:1px solid rgba(255,255,255,.3);padding:6px 15px;border-radius:999px;font-size:.82rem;font-weight:700;margin-bottom:20px}
.hero p{color:#e8eefc;font-size:1.14rem;max-width:58ch}
.hero-actions{display:flex;gap:14px;flex-wrap:wrap;margin-top:30px}
.hero-actions .btn--ghost{color:#fff;border-color:rgba(255,255,255,.55)}
/* trust bar */
.trust{background:var(--ink);color:#e5e7eb}
.trust ul{list-style:none;margin:0;padding:16px 0;display:grid;gap:10px 26px;grid-template-columns:repeat(auto-fit,minmax(210px,1fr))}
.trust li{display:flex;gap:9px;align-items:center;font-weight:600;font-size:.93rem}
.trust .ic{color:var(--accent)}
/* cards */
.grid{display:grid;gap:22px;grid-template-columns:repeat(auto-fit,minmax(280px,1fr))}
.card{background:#fff;border:1px solid var(--line);border-radius:var(--r);padding:28px;box-shadow:var(--shadow)}
.card .num{width:44px;height:44px;border-radius:11px;background:var(--tint);color:var(--primary);display:grid;place-items:center;font-weight:800;margin-bottom:14px}
.card p:last-child{margin-bottom:0}
/* split */
.split{display:grid;gap:40px;align-items:center;grid-template-columns:1fr}
@media(min-width:880px){.split{grid-template-columns:1.05fr .95fr}}
.panel{background:#fff;border:1px solid var(--line);border-radius:var(--r);padding:26px;box-shadow:var(--shadow)}
.facts{list-style:none;margin:0;padding:0;display:grid;gap:16px}
.facts li{display:flex;gap:13px;align-items:flex-start}
.facts .ic{color:var(--primary);margin-top:3px}
.facts strong{display:block;color:var(--ink)}
.hours{width:100%;border-collapse:collapse;font-size:.95rem}
.hours th,.hours td{text-align:left;padding:9px 0;border-bottom:1px solid var(--line)}
.hours th{font-weight:600;color:var(--ink)}
.hours tr:last-child th,.hours tr:last-child td{border-bottom:0}
.hours td{text-align:right;color:var(--ink);font-variant-numeric:tabular-nums}
/* faq */
details{background:#fff;border:1px solid var(--line);border-radius:var(--r);padding:0;margin-bottom:12px;overflow:hidden}
summary{cursor:pointer;font-weight:700;color:var(--ink);padding:18px 22px;list-style:none;display:flex;justify-content:space-between;gap:16px;align-items:center}
summary::-webkit-details-marker{display:none}
summary::after{content:"+";font-size:1.5rem;font-weight:400;color:var(--primary);line-height:1}
details[open] summary::after{content:"−"}
details .body{padding:0 22px 18px}
details .body p:last-child{margin:0}
/* cta band */
.band{background:linear-gradient(120deg,var(--primary),var(--dark));color:#fff;text-align:center}
.band h2{color:#fff}
.band p{color:#e8eefc;max-width:56ch;margin-inline:auto}
/* contact */
form{display:grid;gap:15px}
label{font-weight:600;color:var(--ink);font-size:.93rem;display:block;margin-bottom:6px}
input,textarea,select{width:100%;font:inherit;padding:12px 14px;border:1.5px solid var(--line);border-radius:10px;background:#fff;color:var(--ink)}
input:focus,textarea:focus,select:focus{border-color:var(--primary);outline:none;box-shadow:0 0 0 3px ${pal.primary}22}
textarea{min-height:130px;resize:vertical}
.form-note{font-size:.82rem;color:#9ca3af;margin:4px 0 0}
.map{border:0;width:100%;height:320px;border-radius:var(--r);border:1px solid var(--line)}
/* footer */
footer.site{background:var(--ink);color:#9ca3af;font-size:.9rem;padding:44px 0 30px}
footer.site a{color:#e5e7eb;text-decoration:none}
footer.site a:hover{text-decoration:underline}
.foot-grid{display:grid;gap:28px;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));margin-bottom:28px}
.foot-grid h3{color:#fff;font-size:1rem;margin-bottom:12px}
.foot-bottom{border-top:1px solid #374151;padding-top:20px;display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between}
/* sticky mobile call bar */
.callbar{position:fixed;left:0;right:0;bottom:0;z-index:120;display:flex;background:var(--accent);color:#111;text-decoration:none;font-weight:800;padding:15px;justify-content:center;gap:10px;box-shadow:0 -4px 20px rgba(0,0,0,.18)}
@media(min-width:900px){.callbar{display:none}}
@media(max-width:899px){body{padding-bottom:64px}}
@media print{.callbar,.preview-bar,header.site{display:none}}
</style>
</head>
<body>
${banner}
<a class="skip" href="#main">Skip to content</a>

<div class="topbar"><div class="wrap">
  ${p.phone ? `<span>${icon('phone', 15)} <a href="${esc(tel)}" style="color:inherit;text-decoration:none;font-weight:700">${esc(p.phone)}</a></span>` : ''}
  ${addressLine ? `<span class="tb-secondary">${icon('pin', 15)} ${esc(addressLine)}</span>` : ''}
  ${hoursRows.length ? `<span class="tb-secondary">${icon('clock', 15)} ${esc(hoursRows[0].days)} ${esc(hoursRows[0].time)}</span>` : ''}
</div></div>

<header class="site"><div class="wrap">
  <a class="brand" href="#top"><span class="mark">${esc(initials)}</span><span>${esc(p.name)}</span></a>
  <nav class="main" aria-label="Main">
    <a href="#services">Services</a>
    <a href="#about">About</a>
    <a href="#visit">Visit</a>
    <a href="#faq">FAQ</a>
    <a href="#contact">Contact</a>
  </nav>
  ${p.phone ? `<a class="btn header-cta" href="${esc(tel)}">${icon('phone', 18)} ${esc(p.phone)}</a>` : `<a class="btn header-cta" href="#contact">${esc(c.cta)}</a>`}
</div></header>

<main id="main">
<section class="hero" id="top">
  <div class="wrap">
    <span class="kicker">${esc(c.kicker)}</span>
    <h1>${esc(c.headline)}</h1>
    <p>${esc(c.sub)}</p>
    <div class="hero-actions">
      ${p.phone ? `<a class="btn btn--accent btn--lg" href="${esc(tel)}">${icon('phone', 20)} Call ${esc(p.phone)}</a>` : ''}
      <a class="btn btn--ghost btn--lg" href="#contact">${esc(c.cta)}</a>
    </div>
  </div>
</section>

<section class="trust"><div class="wrap"><ul>
  ${c.trust.map((t) => `<li>${icon('check', 19)}${esc(t)}</li>`).join('')}
</ul></div></section>

<section class="section" id="services">
  <div class="wrap">
    <div class="center">
      <p class="eyebrow">What We Do</p>
      <h2>${esc(label)} Services in ${esc(area)}</h2>
      <p class="lead">${esc(`Whatever you need from a ${labelLower}, start with a phone call. We will tell you honestly what the job involves and what it costs.`)}</p>
    </div>
    <div class="grid" style="margin-top:40px">
      ${c.services
        .map(
          (s, i) => `<article class="card">
        <div class="num">${i + 1}</div>
        <h3>${esc(s.title)}</h3>
        <p>${esc(s.body)}</p>
      </article>`
        )
        .join('')}
    </div>
  </div>
</section>

<section class="section section--tint" id="about">
  <div class="wrap split">
    <div>
      <p class="eyebrow">About Us</p>
      <h2>Local, Independent, Accountable</h2>
      <p>${esc(c.about)}</p>
      <p>${esc(`When you call ${p.name}, you speak to someone who can actually make a decision. That is the advantage of hiring local instead of a national chain — and it is why most of our work comes from people we have served before.`)}</p>
      ${p.phone ? `<a class="btn" href="${esc(tel)}">${icon('phone', 18)} Speak to us now</a>` : ''}
    </div>
    <div class="panel">
      <h3 style="margin-bottom:18px">At a glance</h3>
      <ul class="facts">
        <li>${icon('shield', 22)}<div><strong>Independent ${esc(label)}</strong>Locally owned and operated in ${esc(area)}.</div></li>
        <li>${icon('star', 22)}<div><strong>Reputation-led</strong>Most of our work comes from referrals and repeat customers.</div></li>
        <li>${icon('check', 22)}<div><strong>Clear pricing</strong>You know the price before the work starts.</div></li>
        ${c.emergency ? `<li>${icon('clock', 22)}<div><strong>Fast response</strong>Urgent jobs prioritised — call and we will tell you when we can be there.</div></li>` : ''}
      </ul>
    </div>
  </div>
</section>

<section class="section" id="visit">
  <div class="wrap split">
    <div>
      <p class="eyebrow">Find Us</p>
      <h2>${addressLine ? 'Visit or Call' : 'Serving ' + esc(area)}</h2>
      <ul class="facts" style="margin-bottom:26px">
        ${p.phone ? `<li>${icon('phone', 22)}<div><strong>Phone</strong><a href="${esc(tel)}">${esc(p.phone)}</a></div></li>` : ''}
        ${p.email ? `<li>${icon('mail', 22)}<div><strong>Email</strong><a href="mailto:${esc(p.email)}">${esc(p.email)}</a></div></li>` : ''}
        ${addressLine ? `<li>${icon('pin', 22)}<div><strong>Address</strong>${esc(addressLine)}</div></li>` : ''}
      </ul>
      ${
        hoursRows.length
          ? `<h3>Opening Hours</h3><table class="hours"><tbody>${hoursRows
              .map((h) => `<tr><th scope="row">${esc(h.days)}</th><td>${esc(h.time)}</td></tr>`)
              .join('')}</tbody></table>`
          : `<h3>Opening Hours</h3><p>[ADD YOUR OPENING HOURS HERE]</p>`
      }
    </div>
    <div>
      ${mapEmbed ? `<iframe class="map" src="${esc(mapEmbed)}" title="Map showing the location of ${esc(p.name)}" loading="lazy"></iframe>` : ''}
      ${p.mapsUrl ? `<p style="margin-top:12px"><a href="${esc(p.mapsUrl)}" target="_blank" rel="noopener">Open directions in Maps →</a></p>` : ''}
    </div>
  </div>
</section>

<section class="section section--tint" id="faq">
  <div class="wrap" style="max-width:820px">
    <div class="center"><p class="eyebrow">Questions</p><h2>Frequently Asked</h2></div>
    <div style="margin-top:34px">
      ${c.faq
        .map(
          (f) => `<details>
        <summary>${esc(f.q)}</summary>
        <div class="body"><p>${esc(f.a)}</p></div>
      </details>`
        )
        .join('')}
    </div>
  </div>
</section>

<section class="section band">
  <div class="wrap">
    <h2>${esc(`Ready to get started?`)}</h2>
    <p>${esc(`Call ${p.name} today and get a straight answer about your job — no pressure, no obligation.`)}</p>
    <div style="margin-top:26px">
      ${p.phone ? `<a class="btn btn--accent btn--lg" href="${esc(tel)}">${icon('phone', 20)} Call ${esc(p.phone)}</a>` : `<a class="btn btn--accent btn--lg" href="#contact">${esc(c.cta)}</a>`}
    </div>
  </div>
</section>

<section class="section" id="contact">
  <div class="wrap split">
    <div>
      <p class="eyebrow">Contact</p>
      <h2>Send Us a Message</h2>
      <p class="lead">Tell us what you need and we will get back to you — usually the same day.</p>
      <form ${formAction ? `action="${esc(formAction)}" method="POST"` : `data-mailto="${esc(p.email || '[YOUR-EMAIL@EXAMPLE.COM]')}"`}>
        <div><label for="f-name">Your name</label><input id="f-name" name="name" required autocomplete="name"></div>
        <div><label for="f-contact">Phone or email</label><input id="f-contact" name="contact" required></div>
        <div><label for="f-msg">How can we help?</label><textarea id="f-msg" name="message" required></textarea></div>
        <button class="btn btn--block btn--lg" type="submit">Send Message</button>
        ${formNote}
      </form>
    </div>
    <div class="panel">
      <h3>Prefer to talk?</h3>
      <p>Phone is the fastest way to reach us${c.emergency ? ', especially for urgent work' : ''}.</p>
      ${p.phone ? `<a class="btn btn--block btn--lg" href="${esc(tel)}">${icon('phone', 20)} ${esc(p.phone)}</a>` : ''}
      ${p.email ? `<p style="margin-top:16px">Or email <a href="mailto:${esc(p.email)}">${esc(p.email)}</a></p>` : ''}
      ${p.social.facebook ? `<p style="margin-top:16px"><a href="${esc(p.social.facebook)}" target="_blank" rel="noopener">Find us on Facebook →</a></p>` : ''}
    </div>
  </div>
</section>
</main>

<footer class="site"><div class="wrap">
  <div class="foot-grid">
    <div>
      <h3>${esc(p.name)}</h3>
      <p>${esc(`${label} serving ${area} and the surrounding area.`)}</p>
    </div>
    <div>
      <h3>Contact</h3>
      ${p.phone ? `<p><a href="${esc(tel)}">${esc(p.phone)}</a></p>` : ''}
      ${p.email ? `<p><a href="mailto:${esc(p.email)}">${esc(p.email)}</a></p>` : ''}
      ${addressLine ? `<p>${esc(addressLine)}</p>` : ''}
    </div>
    <div>
      <h3>Pages</h3>
      <p><a href="#services">Services</a></p>
      <p><a href="#about">About</a></p>
      <p><a href="#contact">Contact</a></p>
    </div>
  </div>
  <div class="foot-bottom">
    <span>© ${new Date().getFullYear()} ${esc(p.name)}. All rights reserved.</span>
    <span>Map data © OpenStreetMap contributors</span>
  </div>
</div></footer>

${p.phone ? `<a class="callbar" href="${esc(tel)}">${icon('phone', 20)} Call ${esc(p.phone)}</a>` : ''}

<script>
// Progressive enhancement only — the page is fully usable without JS.
document.querySelectorAll('form[data-mailto]').forEach(function (form) {
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var to = form.dataset.mailto;
    var d = new FormData(form);
    var body = 'Name: ' + d.get('name') + '\\nContact: ' + d.get('contact') + '\\n\\n' + d.get('message');
    window.location.href = 'mailto:' + to + '?subject=' + encodeURIComponent('Website enquiry') + '&body=' + encodeURIComponent(body);
  });
});
</script>
</body>
</html>`;

  return { slug, html, title, area, palette: pal };
}

module.exports = { buildSite, slugify, parseHours, esc };
