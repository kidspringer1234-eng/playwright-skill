/**
 * Single-file website generator.
 *
 * Produces one self-contained index.html per prospect: no build step, no CDN,
 * no external requests. Drop it on any static host and it works.
 */

import { getNiche, getPalette } from './niches.mjs';
import { DAY_NAMES, formatRanges, parseOpeningHours, toSchemaHours } from './hours.mjs';

const esc = (value) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

/** JSON embedded in <script> must not be able to close the tag. */
const jsonScript = (data) => JSON.stringify(data).replace(/</g, '\\u003c');

const initials = (name) => name
  .replace(/[^\w\s]/g, ' ')
  .split(/\s+/)
  .filter(Boolean)
  .slice(0, 2)
  .map((word) => word[0].toUpperCase())
  .join('') || 'B';

const ICONS = {
  phone: '<path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.24 11.4 11.4 0 0 0 3.6.58 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1 11.4 11.4 0 0 0 .57 3.6 1 1 0 0 1-.25 1z"/>',
  pin: '<path d="M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7m0 9.5A2.5 2.5 0 1 1 14.5 9 2.5 2.5 0 0 1 12 11.5"/>',
  clock: '<path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2m1 10.6V6h-2v7.4l5.5 3.3 1-1.7z"/>',
  mail: '<path d="M20 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2m0 4-8 5-8-5V6l8 5 8-5z"/>',
  check: '<path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/>',
  star: '<path d="m12 17.3-6.2 3.7 1.6-7L2 9.2l7.1-.6L12 2l2.9 6.6 7.1.6-5.4 4.8 1.6 7z"/>',
  arrow: '<path d="M12 4l-1.4 1.4L16.2 11H4v2h12.2l-5.6 5.6L12 20l8-8z"/>',
  menu: '<path d="M3 6h18v2H3zm0 5h18v2H3zm0 5h18v2H3z"/>',
};

const icon = (name, size = 20) =>
  `<svg class="i" width="${size}" height="${size}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${ICONS[name]}</svg>`;

function faviconDataUri(text, brand) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${brand}"/><text x="32" y="43" font-family="system-ui,sans-serif" font-size="30" font-weight="700" fill="#fff" text-anchor="middle">${text}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function stylesheet(palette) {
  return `
:root{
  --brand:${palette.brand};--brand-dark:${palette.brandDark};--accent:${palette.accent};
  --hero-from:${palette.heroFrom};--hero-to:${palette.heroTo};
  --bg:#fff;--surface:#f8fafc;--surface-2:#f1f5f9;--text:#0f172a;--muted:#4b5563;
  --border:#e2e8f0;--shadow:0 1px 2px rgba(15,23,42,.06),0 8px 24px -12px rgba(15,23,42,.18);
  --radius:14px;--maxw:1120px;
}
@media (prefers-color-scheme:dark){
  :root{--bg:#0b1120;--surface:#111a2e;--surface-2:#16203a;--text:#e8eefc;--muted:#a3b0c9;
  --border:#233049;--shadow:0 1px 2px rgba(0,0,0,.4),0 10px 30px -14px rgba(0,0,0,.7);}
}
*,*::before,*::after{box-sizing:border-box}
html{scroll-behavior:smooth;-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--text);
  font-family:system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;
  font-size:17px;line-height:1.65;-webkit-font-smoothing:antialiased}
img{max-width:100%;height:auto}
a{color:var(--brand);text-underline-offset:3px}
h1,h2,h3{line-height:1.15;margin:0 0 .5em;letter-spacing:-.02em;font-weight:800}
h2{font-size:clamp(1.6rem,3.4vw,2.4rem)}
h3{font-size:1.12rem;font-weight:700}
p{margin:0 0 1em}
.wrap{width:100%;max-width:var(--maxw);margin:0 auto;padding:0 20px}
section{padding:clamp(56px,8vw,96px) 0}
.eyebrow{text-transform:uppercase;letter-spacing:.12em;font-size:.78rem;font-weight:700;color:var(--brand)}
.lede{font-size:1.08rem;color:var(--muted);max-width:60ch}
.skip{position:absolute;left:-9999px;top:0;background:var(--brand);color:#fff;padding:10px 16px;z-index:100}
.skip:focus{left:8px;top:8px}
:focus-visible{outline:3px solid var(--accent);outline-offset:2px;border-radius:4px}

/* Header */
.hdr{position:sticky;top:0;z-index:50;background:color-mix(in srgb,var(--bg) 88%,transparent);
  backdrop-filter:blur(10px);border-bottom:1px solid transparent;transition:border-color .2s,box-shadow .2s}
.hdr.scrolled{border-bottom-color:var(--border);box-shadow:0 1px 12px rgba(15,23,42,.06)}
.hdr .wrap{display:flex;align-items:center;gap:16px;min-height:68px}
.brand{display:flex;align-items:center;gap:11px;font-weight:800;letter-spacing:-.02em;
  text-decoration:none;color:var(--text);font-size:1.02rem;line-height:1.2}
.mark{width:38px;height:38px;flex:0 0 38px;border-radius:11px;background:linear-gradient(135deg,var(--brand),var(--brand-dark));
  color:#fff;display:grid;place-items:center;font-size:.9rem;font-weight:800;letter-spacing:.02em}
.nav{margin-left:auto;display:flex;align-items:center;gap:6px}
.nav a.link{padding:9px 12px;border-radius:9px;text-decoration:none;color:var(--muted);font-weight:600;font-size:.95rem}
.nav a.link:hover{color:var(--text);background:var(--surface-2)}
.burger{display:none;margin-left:auto;background:none;border:1px solid var(--border);color:var(--text);
  border-radius:10px;padding:8px;cursor:pointer}

/* Buttons */
.btn{display:inline-flex;align-items:center;justify-content:center;gap:9px;padding:13px 22px;border-radius:11px;
  font-weight:700;font-size:1rem;text-decoration:none;border:1px solid transparent;cursor:pointer;
  transition:transform .12s ease,box-shadow .2s ease,background .2s ease;white-space:nowrap}
.btn:active{transform:translateY(1px)}
.btn-primary{background:var(--brand);color:#fff;box-shadow:0 6px 18px -8px var(--brand)}
.btn-primary:hover{background:var(--brand-dark)}
.btn-ghost{background:transparent;color:var(--text);border-color:var(--border)}
.btn-ghost:hover{background:var(--surface-2)}
.btn-light{background:#fff;color:#0f172a}
.btn-light:hover{background:#eef2f7}
.btn-outline-light{background:rgba(255,255,255,.08);color:#fff;border-color:rgba(255,255,255,.35)}
.btn-outline-light:hover{background:rgba(255,255,255,.16)}
.btn-sm{padding:10px 16px;font-size:.94rem}

/* Hero */
.hero{background:linear-gradient(150deg,var(--hero-from),var(--hero-to));color:#fff;position:relative;overflow:hidden;
  padding:clamp(64px,9vw,120px) 0 clamp(56px,8vw,104px)}
.hero::after{content:"";position:absolute;inset:0;pointer-events:none;
  background:radial-gradient(70% 55% at 78% 8%,color-mix(in srgb,var(--accent) 30%,transparent),transparent 70%)}
.hero .wrap{position:relative;z-index:1}
.hero .eyebrow{color:var(--accent)}
.hero h1{font-size:clamp(2.2rem,6vw,4rem);margin:.35em 0 .3em;max-width:16ch}
.hero p.lede{color:rgba(255,255,255,.9);font-size:clamp(1.05rem,2vw,1.28rem);max-width:52ch}
.cta{display:flex;flex-wrap:wrap;gap:12px;margin-top:30px}
.badges{display:flex;flex-wrap:wrap;gap:10px 26px;margin-top:34px;padding-top:26px;
  border-top:1px solid rgba(255,255,255,.18);color:rgba(255,255,255,.94);font-weight:600;font-size:.95rem}
.badges span{display:inline-flex;align-items:center;gap:8px}
.badges .i{color:var(--accent)}

/* Cards */
.grid{display:grid;gap:18px;grid-template-columns:repeat(auto-fit,minmax(280px,1fr))}
.card{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:26px;
  transition:transform .15s ease,box-shadow .2s ease}
.card:hover{transform:translateY(-3px);box-shadow:var(--shadow)}
.card h3{margin-bottom:.35em}
.card p{margin:0;color:var(--muted);font-size:.97rem}
.chip{width:42px;height:42px;border-radius:11px;display:grid;place-items:center;margin-bottom:16px;
  background:color-mix(in srgb,var(--brand) 14%,transparent);color:var(--brand)}

/* Split */
.split{display:grid;gap:clamp(28px,5vw,64px);grid-template-columns:1.05fr .95fr;align-items:center}
.stats{display:grid;grid-template-columns:repeat(2,1fr);gap:14px;margin-top:26px}
.stat{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:20px}
.stat b{display:block;font-size:1.7rem;line-height:1.1;color:var(--brand);letter-spacing:-.03em}
.stat span{font-size:.9rem;color:var(--muted)}
.panel{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:clamp(22px,3vw,32px)}

/* Hours */
.hours{width:100%;border-collapse:collapse}
.hours th,.hours td{text-align:left;padding:12px 4px;border-bottom:1px solid var(--border);font-size:.98rem}
.hours th{font-weight:600;color:var(--muted)}
.hours td{text-align:right;font-variant-numeric:tabular-nums;font-weight:600}
.hours tr.today th,.hours tr.today td{color:var(--brand)}
.status{display:inline-flex;align-items:center;gap:8px;font-weight:700;font-size:.95rem;
  padding:7px 14px;border-radius:999px;border:1px solid var(--border);background:var(--bg)}
.status::before{content:"";width:9px;height:9px;border-radius:50%;background:var(--muted)}
.status.open{color:#15803d;border-color:#86efac;background:#f0fdf4}
.status.open::before{background:#16a34a}
.status.closed{color:#b91c1c;border-color:#fca5a5;background:#fef2f2}
.status.closed::before{background:#dc2626}
@media (prefers-color-scheme:dark){
  .status.open{background:rgba(22,163,74,.12);color:#86efac;border-color:rgba(134,239,172,.3)}
  .status.closed{background:rgba(220,38,38,.12);color:#fca5a5;border-color:rgba(252,165,165,.3)}
}

/* Contact */
.contact-list{list-style:none;margin:0 0 26px;padding:0;display:grid;gap:14px}
.contact-list li{display:flex;gap:14px;align-items:flex-start}
.contact-list .chip{margin:0;flex:0 0 42px}
.contact-list a{font-weight:700;text-decoration:none;font-size:1.05rem}
.contact-list a:hover{text-decoration:underline}
.contact-list small{display:block;color:var(--muted);font-weight:500;font-size:.88rem;text-transform:uppercase;letter-spacing:.06em}
form{display:grid;gap:14px}
label{font-weight:600;font-size:.92rem;display:block;margin-bottom:6px}
input,textarea,select{width:100%;padding:12px 14px;font:inherit;font-size:1rem;color:var(--text);
  background:var(--bg);border:1px solid var(--border);border-radius:10px}
input:focus,textarea:focus{border-color:var(--brand);outline:none;box-shadow:0 0 0 3px color-mix(in srgb,var(--brand) 22%,transparent)}
textarea{min-height:120px;resize:vertical}
.form-note{font-size:.86rem;color:var(--muted);margin:0}

/* Reviews */
.quote{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:26px}
.quote .i{color:var(--accent)}
.quote blockquote{margin:12px 0 16px;font-size:1.05rem;line-height:1.6}
.quote cite{font-style:normal;font-weight:700;font-size:.95rem}

/* Footer */
footer{background:var(--surface);border-top:1px solid var(--border);padding:46px 0 100px;color:var(--muted);font-size:.93rem}
footer .wrap{display:flex;flex-wrap:wrap;gap:18px;justify-content:space-between;align-items:center}
footer a{color:var(--muted)}

/* Sticky mobile call bar */
.callbar{position:fixed;left:0;right:0;bottom:0;z-index:60;display:none;gap:10px;padding:10px 14px
  calc(10px + env(safe-area-inset-bottom));background:color-mix(in srgb,var(--bg) 94%,transparent);
  backdrop-filter:blur(10px);border-top:1px solid var(--border)}
.callbar .btn{flex:1}

/* Demo banner */
.demo-banner{background:#111827;color:#fff;text-align:center;padding:11px 16px;font-size:.92rem;font-weight:600}
.demo-banner a{color:#fbbf24}

@media (max-width:860px){
  .split{grid-template-columns:1fr}
}
@media (max-width:720px){
  .nav{position:fixed;inset:68px 0 auto;flex-direction:column;align-items:stretch;gap:4px;padding:14px 20px 22px;
    background:var(--bg);border-bottom:1px solid var(--border);display:none;box-shadow:var(--shadow)}
  .nav.open{display:flex}
  .nav a.link{padding:13px 12px;font-size:1.02rem}
  .nav .btn{margin-top:8px}
  .burger{display:block}
  .callbar{display:flex}
  footer{padding-bottom:96px}
  .stats{grid-template-columns:1fr}
}
@media (prefers-reduced-motion:reduce){
  html{scroll-behavior:auto}
  *{transition:none!important;animation:none!important}
}
@media print{.hdr,.callbar,.demo-banner{display:none}}
`.trim();
}

function clientScript() {
  // Plain ES5-ish string concatenation: no template literals, so this survives
  // being embedded in a JS template literal upstream without escaping games.
  return `
(function(){
  var hdr=document.querySelector('.hdr');
  var onScroll=function(){ hdr.classList.toggle('scrolled', window.scrollY>8); };
  onScroll(); window.addEventListener('scroll',onScroll,{passive:true});

  var burger=document.querySelector('.burger'), nav=document.querySelector('.nav');
  if(burger){
    burger.addEventListener('click',function(){
      var open=nav.classList.toggle('open');
      burger.setAttribute('aria-expanded', open?'true':'false');
    });
    nav.addEventListener('click',function(e){
      if(e.target.closest('a')){ nav.classList.remove('open'); burger.setAttribute('aria-expanded','false'); }
    });
  }

  var el=document.getElementById('open-status');
  if(el && el.dataset.hours){
    var days=JSON.parse(el.dataset.hours);
    var now=new Date();
    var idx=(now.getDay()+6)%7;                       // JS Sunday=0 -> Monday=0
    var mins=now.getHours()*60+now.getMinutes();
    var toMin=function(t){ var p=t.split(':'); return (+p[0])*60+(+p[1]); };
    var open=(days[idx]||[]).some(function(r){ return mins>=toMin(r[0]) && mins<toMin(r[1]); });
    el.classList.add(open?'open':'closed');
    el.textContent=open?'Open now':'Closed now';
    var rows=document.querySelectorAll('.hours tbody tr');
    if(rows[idx]) rows[idx].classList.add('today');
  }

  var form=document.querySelector('form[data-mailto]');
  if(form){
    form.addEventListener('submit',function(e){
      e.preventDefault();
      var get=function(n){ var f=form.elements[n]; return f?String(f.value||'').trim():''; };
      var body='Name: '+get('name')+'\\nPhone: '+get('phone')+'\\nEmail: '+get('email')+'\\n\\n'+get('message');
      window.location.href='mailto:'+form.dataset.mailto
        +'?subject='+encodeURIComponent('Website enquiry from '+(get('name')||'your website'))
        +'&body='+encodeURIComponent(body);
    });
  }
})();
`.trim();
}

/**
 * @param {object} p     prospect record
 * @param {object} opts  { services, tagline, about, formEndpoint, contactEmail,
 *                         reviews, use12Hour, demo, sellerName, sellerPhone }
 */
export function renderSite(p, opts = {}) {
  const niche = getNiche(p.niche);
  const palette = getPalette(p.niche);
  const services = (opts.services?.length ? opts.services : niche.services).slice(0, 6);
  const trust = niche.trust;
  const tagline = opts.tagline || niche.tagline;
  const cityLine = [p.city, p.state].filter(Boolean).join(', ');
  const use12Hour = opts.use12Hour ?? ['US', 'CA', 'PH', 'AU', 'NZ'].includes(p.country);
  const hours = parseOpeningHours(p.hours);
  const contactEmail = opts.contactEmail || p.email || '';
  const directions = p.mapsUrl || (p.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.name} ${p.address}`)}` : '');
  const mark = initials(p.name);
  const description = `${p.name} - ${niche.label.toLowerCase()} in ${cityLine || 'your area'}. ${tagline}.${p.phone ? ` Call ${p.phone}.` : ''}`;

  const schema = {
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    name: p.name,
    description,
    ...(p.phone && { telephone: p.phone }),
    ...(contactEmail && { email: contactEmail }),
    ...(p.street || p.city ? {
      address: {
        '@type': 'PostalAddress',
        ...(p.street && { streetAddress: p.street }),
        ...(p.city && { addressLocality: p.city }),
        ...(p.state && { addressRegion: p.state }),
        ...(p.postcode && { postalCode: p.postcode }),
        ...(p.country && { addressCountry: p.country }),
      },
    } : {}),
    ...(p.lat && p.lon && { geo: { '@type': 'GeoCoordinates', latitude: p.lat, longitude: p.lon } }),
    ...(hours.parsed && { openingHoursSpecification: toSchemaHours(hours) }),
    areaServed: cityLine || undefined,
    knowsAbout: services,
  };

  const callBtn = (cls) => (p.phone
    ? `<a class="btn ${cls}" href="tel:${esc(p.phoneDial)}">${icon('phone')} Call ${esc(p.phone)}</a>`
    : '');

  const hoursMarkup = hours.parsed
    ? `<table class="hours"><tbody>${DAY_NAMES.map((day, i) =>
        `<tr><th scope="row">${day}</th><td>${esc(formatRanges(hours.days[i], use12Hour))}</td></tr>`).join('')}</tbody></table>`
    : (hours.raw
      ? `<p style="font-weight:600">${esc(hours.raw)}</p>`
      : `<p data-todo="hours">Call us for current opening hours.</p>`);

  const reviewsSection = opts.reviews
    ? `
  <section id="reviews" style="background:var(--surface-2)">
    <div class="wrap">
      <p class="eyebrow">Reviews</p>
      <h2>What our customers say</h2>
      <p class="lede">Real quotes from real customers - swap the placeholders below for reviews you already have.</p>
      <div class="grid" style="margin-top:34px">
        ${[1, 2, 3].map(() => `<div class="quote" data-todo="review">
          <div>${icon('star', 18).repeat(5)}</div>
          <blockquote>[Paste a real customer review here. Keep it short and specific - what job you did and how it went.]</blockquote>
          <cite>[Customer first name], ${esc(p.city || 'local customer')}</cite>
        </div>`).join('\n        ')}
      </div>
    </div>
  </section>`
    : '';

  const formAction = opts.formEndpoint
    ? ` action="${esc(opts.formEndpoint)}" method="POST"`
    : (contactEmail ? ` data-mailto="${esc(contactEmail)}"` : ' data-todo="form-endpoint"');

  const formNote = opts.formEndpoint
    ? 'We reply to every message, usually within one business day.'
    : (contactEmail
      ? 'This form opens your email app. Connect a form service before launch for direct delivery.'
      : 'TODO: add a contact email or form endpoint before this site goes live.');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(p.name)}${cityLine ? ` | ${esc(niche.label)} in ${esc(cityLine)}` : ''}</title>
<meta name="description" content="${esc(description)}">
<meta name="theme-color" content="${palette.brand}">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(p.name)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:locale" content="en">
<link rel="icon" href="${faviconDataUri(mark, palette.brand)}">
<link rel="canonical" href="https://example.com/"><!-- TODO: real domain before launch -->
<style>${stylesheet(palette)}</style>
<script type="application/ld+json">${jsonScript(schema)}</script>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
${opts.demo ? `<div class="demo-banner">Preview site built for <strong>${esc(p.name)}</strong> - not live yet.${opts.sellerPhone ? ` Call ${esc(opts.sellerName || 'us')} on <a href="tel:${esc(String(opts.sellerPhone).replace(/[^\d+]/g, ''))}">${esc(opts.sellerPhone)}</a> to claim it.` : ''}</div>` : ''}

<header class="hdr">
  <div class="wrap">
    <a class="brand" href="#top"><span class="mark">${esc(mark)}</span><span>${esc(p.name)}</span></a>
    <button class="burger" aria-label="Menu" aria-expanded="false" aria-controls="nav">${icon('menu', 22)}</button>
    <nav class="nav" id="nav" aria-label="Main">
      <a class="link" href="#services">Services</a>
      <a class="link" href="#about">About</a>
      <a class="link" href="#hours">Hours</a>
      <a class="link" href="#contact">Contact</a>
      ${p.phone ? `<a class="btn btn-primary btn-sm" href="tel:${esc(p.phoneDial)}">${icon('phone', 18)} Call now</a>` : `<a class="btn btn-primary btn-sm" href="#contact">Get in touch</a>`}
    </nav>
  </div>
</header>

<main id="main">
<section class="hero" id="top">
  <div class="wrap">
    <p class="eyebrow">${esc(niche.label)}${cityLine ? ` &middot; ${esc(cityLine)}` : ''}</p>
    <h1>${esc(p.name)}</h1>
    <p class="lede">${esc(tagline)}${cityLine ? `. Proudly serving ${esc(cityLine)} and the surrounding area.` : '.'}</p>
    <div class="cta">
      ${p.phone ? `<a class="btn btn-light" href="tel:${esc(p.phoneDial)}">${icon('phone')} Call ${esc(p.phone)}</a>` : ''}
      <a class="btn btn-outline-light" href="#contact">${niche.booking ? 'Book an appointment' : 'Request a quote'} ${icon('arrow', 18)}</a>
    </div>
    <div class="badges">
      ${trust.map((item) => `<span>${icon('check', 18)}${esc(item)}</span>`).join('\n      ')}
    </div>
  </div>
</section>

<section id="services">
  <div class="wrap">
    <p class="eyebrow">What we do</p>
    <h2>${niche.menu ? 'On the menu' : 'Our services'}</h2>
    <p class="lede">${esc(niche.emergency ? 'Same-day and emergency work available - call and we will tell you honestly when we can be there.' : 'Straight answers, fair prices, and work we stand behind.')}</p>
    <div class="grid" style="margin-top:34px">
      ${services.map((service) => `<article class="card">
        <div class="chip">${icon('check')}</div>
        <h3>${esc(service)}</h3>
        <p data-todo="service-copy">Tell customers what this includes and roughly what it costs. Two sentences is plenty.</p>
      </article>`).join('\n      ')}
    </div>
  </div>
</section>

<section id="about" style="background:var(--surface-2)">
  <div class="wrap split">
    <div>
      <p class="eyebrow">About us</p>
      <h2>Local, reliable, and easy to reach</h2>
      <p data-todo="about-copy">${esc(p.name)} has been looking after ${esc(cityLine || 'customers in our area')} with ${esc(niche.label.toLowerCase())} work you can trust. <strong>Replace this paragraph</strong> with the owner's own words: how long you have been going, who you serve, and what you do differently.</p>
      <p>${esc(niche.emergency ? 'When something goes wrong you want someone who picks up the phone. That is us.' : 'We show up when we say we will, quote before we start, and leave the place tidy.')}</p>
      <div class="stats">
        <div class="stat" data-todo="stat"><b>15+</b><span>years serving the area</span></div>
        <div class="stat" data-todo="stat"><b>1,000+</b><span>jobs completed</span></div>
      </div>
    </div>
    <div class="panel">
      <h3 style="margin-bottom:18px">Why customers choose us</h3>
      <ul class="contact-list">
        ${trust.concat(niche.emergency ? ['Fast response when it matters'] : ['Clear, written quotes']).map((item) => `<li><span class="chip">${icon('check')}</span><div><strong>${esc(item)}</strong><small style="text-transform:none;letter-spacing:0;font-size:.9rem">One line on what this means for the customer.</small></div></li>`).join('\n        ')}
      </ul>
    </div>
  </div>
</section>
${reviewsSection}

<section id="hours">
  <div class="wrap split">
    <div>
      <p class="eyebrow">Opening hours</p>
      <h2>When we are open</h2>
      <p class="lede">${esc(niche.emergency ? 'Outside these hours, call anyway - emergency callouts are available.' : 'Drop in during opening hours or get in touch any time and we will come back to you.')}</p>
      <p id="open-status" class="status"${hours.parsed ? ` data-hours="${esc(JSON.stringify(hours.days))}"` : ''}>See hours</p>
    </div>
    <div class="panel">
      ${hoursMarkup}
    </div>
  </div>
</section>

<section id="contact" style="background:var(--surface-2)">
  <div class="wrap split">
    <div>
      <p class="eyebrow">Get in touch</p>
      <h2>${niche.booking ? 'Book your appointment' : 'Get a free quote'}</h2>
      <p class="lede">${p.phone ? 'The fastest way to reach us is a phone call.' : 'Send us a message and we will get straight back to you.'}</p>
      <ul class="contact-list" style="margin-top:26px">
        ${p.phone ? `<li><span class="chip">${icon('phone')}</span><div><small>Phone</small><a href="tel:${esc(p.phoneDial)}">${esc(p.phone)}</a></div></li>` : ''}
        ${contactEmail ? `<li><span class="chip">${icon('mail')}</span><div><small>Email</small><a href="mailto:${esc(contactEmail)}">${esc(contactEmail)}</a></div></li>` : ''}
        ${p.address ? `<li><span class="chip">${icon('pin')}</span><div><small>Find us</small>${directions ? `<a href="${esc(directions)}" target="_blank" rel="noopener">${esc(p.address)}</a>` : `<span>${esc(p.address)}</span>`}</div></li>` : ''}
      </ul>
      ${p.phone ? callBtn('btn-primary') : ''}
    </div>
    <div class="panel">
      <h3 style="margin-bottom:16px">Send us a message</h3>
      <form${formAction}>
        <div><label for="f-name">Your name</label><input id="f-name" name="name" autocomplete="name" required></div>
        <div><label for="f-phone">Phone</label><input id="f-phone" name="phone" type="tel" autocomplete="tel" required></div>
        <div><label for="f-email">Email</label><input id="f-email" name="email" type="email" autocomplete="email"></div>
        <div><label for="f-message">How can we help?</label><textarea id="f-message" name="message" required></textarea></div>
        <button class="btn btn-primary" type="submit">Send message ${icon('arrow', 18)}</button>
        <p class="form-note">${esc(formNote)}</p>
      </form>
    </div>
  </div>
</section>
</main>

<footer>
  <div class="wrap">
    <div>
      <strong style="color:var(--text)">${esc(p.name)}</strong>${p.address ? `<br>${esc(p.address)}` : ''}
      ${p.phone ? `<br><a href="tel:${esc(p.phoneDial)}">${esc(p.phone)}</a>` : ''}
    </div>
    <div>&copy; <span id="yr">${new Date().getFullYear()}</span> ${esc(p.name)}. All rights reserved.</div>
  </div>
</footer>

${p.phone || directions ? `<div class="callbar">
  ${p.phone ? `<a class="btn btn-primary" href="tel:${esc(p.phoneDial)}">${icon('phone', 18)} Call</a>` : ''}
  ${directions ? `<a class="btn btn-ghost" href="${esc(directions)}" target="_blank" rel="noopener">${icon('pin', 18)} Directions</a>` : `<a class="btn btn-ghost" href="#contact">${icon('mail', 18)} Message</a>`}
</div>` : ''}
<script>${clientScript()}</script>
</body>
</html>
`;
}

/** Every `data-todo` in the generated page, as a human checklist. */
export function placeholderChecklist(html) {
  const found = [...html.matchAll(/data-todo="([^"]+)"/g)].map((m) => m[1]);
  const counts = found.reduce((acc, key) => ({ ...acc, [key]: (acc[key] || 0) + 1 }), {});
  const LABELS = {
    'service-copy': 'Service descriptions - two sentences each',
    'about-copy': 'About paragraph in the owner\'s own words',
    stat: 'Real numbers (years in business, jobs done)',
    review: 'Real customer reviews - never invent these',
    hours: 'Opening hours',
    'form-endpoint': 'Contact form delivery (Formspree/Netlify Forms)',
  };
  return Object.entries(counts).map(([key, n]) => `- [ ] ${LABELS[key] || key}${n > 1 ? ` (${n} places)` : ''}`);
}
