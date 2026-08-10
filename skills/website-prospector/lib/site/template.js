/**
 * Single-file website generator.
 *
 * Output is one self-contained index.html: no build step, no CDN, no external
 * fonts or images. That matters for this offer - the buyer can host it on
 * anything (Netlify drop, GitHub Pages, their existing cPanel) and it will
 * never break because a third party went away.
 *
 * Honesty rules baked in:
 *  - no invented testimonials, awards, years-in-business, or credentials
 *  - review counts/ratings render only when they came from real source data
 *  - anything the owner must supply is emitted as a [[REPLACE: ...]] marker
 */

const { escapeHtml, formatPhone, slugify } = require('../util');
const { themeFor } = require('./themes');

// Inline SVG icons, indexed by position in the services grid.
const ICONS = [
  'M12 2 4 7v10l8 5 8-5V7z',
  'M3 12h4l3 8 4-16 3 8h4',
  'M12 3v18M3 12h18',
  'M4 6h16v12H4zM4 10h16',
  'M12 21s-7-4.35-7-10a7 7 0 0 1 14 0c0 5.65-7 10-7 10z',
  'M20 6 9 17l-5-5',
];

function icon(index) {
  const d = ICONS[index % ICONS.length];
  return `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${d}"/></svg>`;
}

/**
 * A placeholder the owner must fill in. Rendered loudly on purpose - a site
 * that ships with an unfilled placeholder is worse than no site, so these are
 * impossible to miss on the page and greppable in the source.
 */
function todo(text) {
  return `<mark class="todo">[[REPLACE: ${escapeHtml(text)}]]</mark>`;
}

function starRow(rating) {
  const rounded = Math.round(Number(rating) || 0);
  let out = '';
  for (let i = 1; i <= 5; i++) {
    out += `<span class="star${i <= rounded ? '' : ' star--off'}" aria-hidden="true">★</span>`;
  }
  return out;
}

function addressLine(lead) {
  return [lead.street, lead.city, [lead.region, lead.postcode].filter(Boolean).join(' ')]
    .filter(Boolean)
    .join(', ');
}

function mapsHref(lead) {
  if (lead.lat != null && lead.lon != null) {
    return `https://www.google.com/maps/search/?api=1&query=${lead.lat},${lead.lon}`;
  }
  const query = [lead.name, addressLine(lead)].filter(Boolean).join(' ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

/**
 * Splits one opening-hours line into day + time.
 *
 * Handles both formats the sources emit:
 *   OSM     "Mo-Fr 07:00-18:00"      (days, space, time)
 *   Places  "Monday: 9:00 AM – 5:00 PM"  (days, colon, time)
 * Splitting naively on ":" mangles the OSM form into "Mo-Fr 07" / "00-18:00".
 */
function splitHoursRow(row) {
  const places = row.match(/^([A-Za-z][A-Za-z,\-\s]*?):\s*(.+)$/);
  if (places) return { day: places[1].trim(), time: places[2].trim() };

  const osm = row.match(/^([^\d]+?)\s+(\d.*)$/);
  if (osm) return { day: osm[1].trim(), time: osm[2].trim() };

  return { day: row.trim(), time: '' };
}

function hoursBlock(lead) {
  if (!lead.hours) {
    return `<p class="muted">${todo('add your opening hours')}</p>`;
  }
  const rows = String(lead.hours)
    .split(/;\s*/)
    .map((line) => line.trim())
    .filter(Boolean);

  return `<ul class="hours">${rows
    .map((row) => {
      const { day, time } = splitHoursRow(row);
      return `<li><span>${escapeHtml(day)}</span><span>${escapeHtml(time || '—')}</span></li>`;
    })
    .join('')}</ul>`;
}

function jsonLd(lead, { siteUrl }) {
  const data = {
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    name: lead.name,
    description: `${lead.name} - ${lead.category || 'local business'} serving ${lead.city || 'the local area'}.`,
    ...(siteUrl ? { url: siteUrl } : {}),
    ...(lead.phoneE164 ? { telephone: lead.phoneE164 } : {}),
    ...(lead.email ? { email: lead.email } : {}),
    address: {
      '@type': 'PostalAddress',
      ...(lead.street ? { streetAddress: lead.street } : {}),
      ...(lead.city ? { addressLocality: lead.city } : {}),
      ...(lead.region ? { addressRegion: lead.region } : {}),
      ...(lead.postcode ? { postalCode: lead.postcode } : {}),
      ...(lead.country ? { addressCountry: lead.country } : {}),
    },
    ...(lead.lat && lead.lon
      ? {
          geo: {
            '@type': 'GeoCoordinates',
            latitude: lead.lat,
            longitude: lead.lon,
          },
        }
      : {}),
    ...(lead.rating && lead.reviews
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: lead.rating,
            reviewCount: lead.reviews,
          },
        }
      : {}),
  };
  // Business names come from third-party data, so they are untrusted. Inside a
  // <script> block HTML escaping does not apply - the only safe move is to
  // escape the characters that could close the tag, as unicode escapes.
  return JSON.stringify(data, null, 2)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

function contactPanel(lead) {
  const phone = lead.phoneE164 || lead.phone;
  const rows = [];

  if (phone) {
    rows.push(`
        <a class="contact-row" href="tel:${escapeHtml(phone)}">
          <span class="contact-label">Phone</span>
          <span class="contact-value">${escapeHtml(formatPhone(lead.phone || phone))}</span>
        </a>`);
  }
  if (lead.email) {
    rows.push(`
        <a class="contact-row" href="mailto:${escapeHtml(lead.email)}">
          <span class="contact-label">Email</span>
          <span class="contact-value">${escapeHtml(lead.email)}</span>
        </a>`);
  }
  const address = addressLine(lead);
  if (address) {
    rows.push(`
        <a class="contact-row" href="${escapeHtml(mapsHref(lead))}" target="_blank" rel="noopener">
          <span class="contact-label">Visit</span>
          <span class="contact-value">${escapeHtml(address)}</span>
        </a>`);
  }
  if (!rows.length) {
    rows.push(`
        <div class="contact-row">
          <span class="contact-label">Phone</span>
          <span class="contact-value">${todo('add your phone number')}</span>
        </div>`);
  }
  return rows.join('');
}

function quoteForm(lead) {
  // No backend is assumed. mailto keeps the form working the moment it is
  // hosted; swap the action for a form service if the buyer wants inbox rules.
  const action = lead.email
    ? `mailto:${escapeHtml(lead.email)}`
    : '[[REPLACE: form action - mailto:you@yourbusiness.com or a form service URL]]';
  return `
      <form class="quote" action="${action}" method="post" enctype="text/plain">
        <div class="field">
          <label for="q-name">Your name</label>
          <input id="q-name" name="name" type="text" autocomplete="name" required>
        </div>
        <div class="field">
          <label for="q-contact">Phone or email</label>
          <input id="q-contact" name="contact" type="text" autocomplete="tel" required>
        </div>
        <div class="field">
          <label for="q-detail">What do you need?</label>
          <textarea id="q-detail" name="details" rows="4" required></textarea>
        </div>
        <button class="btn btn--primary btn--block" type="submit">Request a free quote</button>
        <p class="form-note">We reply to every request. No spam, ever.</p>
      </form>`;
}

/**
 * @param {object} lead   verified + scored lead record
 * @param {object} [opts] { siteUrl, tagline, year }
 * @returns {string} complete HTML document
 */
function renderSite(lead, opts = {}) {
  const theme = themeFor(lead.industry);
  const { palette } = theme;
  const year = opts.year || new Date().getFullYear();
  const name = lead.name || 'Your Business';
  const tagline = opts.tagline || theme.tagline;
  const phone = lead.phoneE164 || lead.phone || '';
  const telHref = phone ? `tel:${phone}` : '#contact';
  const serviceArea = lead.city
    ? `${lead.city}${lead.region ? `, ${lead.region}` : ''}`
    : '[[REPLACE: your service area]]';
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase();

  const favicon = `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${palette.brand}"/><text x="32" y="43" font-family="system-ui,sans-serif" font-size="30" font-weight="700" fill="#fff" text-anchor="middle">${initials}</text></svg>`,
  )}`;

  const servicesHtml = theme.services
    .map(
      ([title, body], index) => `
          <article class="card">
            ${icon(index)}
            <h3>${escapeHtml(title)}</h3>
            <p>${escapeHtml(body)}</p>
          </article>`,
    )
    .join('');

  const trustHtml = theme.trust
    .map((item) => `<li>${escapeHtml(item)}</li>`)
    .join('');

  // Ratings render only when they are real, sourced numbers.
  const ratingHtml =
    lead.rating && lead.reviews
      ? `
      <section class="section section--tint" aria-labelledby="reviews-h">
        <div class="wrap center">
          <h2 id="reviews-h">What customers say</h2>
          <div class="rating">
            <div class="stars">${starRow(lead.rating)}</div>
            <p class="rating-line"><strong>${escapeHtml(lead.rating)}</strong> average from <strong>${escapeHtml(lead.reviews)}</strong> reviews</p>
          </div>
          <p class="muted">${todo('paste 2-3 real customer reviews here')}</p>
        </div>
      </section>`
      : '';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(name)} | ${escapeHtml(lead.category || 'Local Services')}${lead.city ? ` in ${escapeHtml(lead.city)}` : ''}</title>
<meta name="description" content="${escapeHtml(`${name} - ${tagline}. ${lead.city ? `Serving ${serviceArea}. ` : ''}Call for a free quote.`)}">
<meta name="theme-color" content="${palette.brand}">
<link rel="icon" href="${favicon}">
<meta property="og:type" content="website">
<meta property="og:title" content="${escapeHtml(name)}">
<meta property="og:description" content="${escapeHtml(tagline)}">
<style>
  :root{
    --brand:${palette.brand};
    --brand-dark:${palette.brandDark};
    --accent:${palette.accent};
    --ink:${palette.ink};
    --muted:#5b6472;
    --line:#e3e7ee;
    --bg:#ffffff;
    --tint:#f5f7fb;
    --radius:14px;
    --wrap:1140px;
  }
  *,*::before,*::after{box-sizing:border-box}
  html{scroll-behavior:smooth}
  body{
    margin:0;background:var(--bg);color:var(--ink);
    font:16px/1.65 system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;
    -webkit-font-smoothing:antialiased;
  }
  img{max-width:100%;display:block}
  a{color:var(--brand)}
  h1,h2,h3{line-height:1.2;margin:0 0 .5em;letter-spacing:-.02em}
  h1{font-size:clamp(2rem,5vw,3.4rem);font-weight:800}
  h2{font-size:clamp(1.5rem,3.2vw,2.25rem);font-weight:750}
  h3{font-size:1.15rem;font-weight:700}
  p{margin:0 0 1rem}
  .wrap{max-width:var(--wrap);margin:0 auto;padding:0 20px}
  .center{text-align:center}
  .muted{color:var(--muted)}
  .skip{position:absolute;left:-9999px}
  .skip:focus{left:12px;top:12px;background:#fff;padding:10px 16px;z-index:99;border-radius:8px}

  /* header */
  header{position:sticky;top:0;z-index:50;background:rgba(255,255,255,.92);backdrop-filter:blur(10px);border-bottom:1px solid var(--line)}
  .bar{display:flex;align-items:center;gap:16px;min-height:68px}
  .brand{display:flex;align-items:center;gap:10px;font-weight:800;font-size:1.05rem;text-decoration:none;color:var(--ink);min-width:0}
  .brand .name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .mark{width:34px;height:34px;border-radius:9px;background:var(--brand);color:#fff;display:grid;place-items:center;font-size:.85rem;font-weight:800;flex:0 0 auto}
  nav{margin-left:auto;display:none;gap:22px}
  nav a{color:var(--muted);text-decoration:none;font-weight:600;font-size:.94rem}
  nav a:hover{color:var(--brand)}
  .bar .btn{margin-left:auto;flex:0 0 auto}
  nav+.btn{margin-left:0}
  .call-short{display:none}
  @media(min-width:900px){nav{display:flex}}
  @media(max-width:600px){
    .bar{gap:10px}
    .brand{font-size:.95rem}
    .call-full{display:none}
    .call-short{display:inline}
    .btn{padding:11px 18px}
  }

  /* buttons */
  .btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:13px 22px;border-radius:999px;font-weight:700;text-decoration:none;border:2px solid transparent;cursor:pointer;font-size:1rem;transition:transform .12s ease,box-shadow .12s ease}
  .btn--primary{background:var(--brand);color:#fff;box-shadow:0 8px 20px -8px var(--brand)}
  .btn--primary:hover{transform:translateY(-1px);background:var(--brand-dark)}
  .btn--ghost{background:transparent;color:#fff;border-color:rgba(255,255,255,.55)}
  .btn--ghost:hover{background:rgba(255,255,255,.14)}
  .btn--outline{background:#fff;color:var(--brand);border-color:var(--brand)}
  .btn--block{width:100%}

  /* hero */
  .hero{position:relative;color:#fff;background:linear-gradient(135deg,var(--brand) 0%,var(--brand-dark) 100%);overflow:hidden}
  .hero::after{content:"";position:absolute;inset:0;opacity:.14;background-image:radial-gradient(circle at 1px 1px,#fff 1px,transparent 0);background-size:22px 22px}
  .hero .wrap{position:relative;z-index:1;padding-top:76px;padding-bottom:76px}
  .hero h1{max-width:17ch}
  .eyebrow{display:inline-block;background:rgba(255,255,255,.16);border:1px solid rgba(255,255,255,.28);padding:6px 14px;border-radius:999px;font-size:.82rem;font-weight:700;letter-spacing:.04em;text-transform:uppercase;margin-bottom:18px}
  .hero p.lead{font-size:1.15rem;max-width:60ch;color:rgba(255,255,255,.92)}
  .cta-row{display:flex;flex-wrap:wrap;gap:12px;margin-top:26px}
  .chips{list-style:none;display:flex;flex-wrap:wrap;gap:10px 22px;padding:0;margin:32px 0 0;font-weight:600;font-size:.92rem;color:rgba(255,255,255,.92)}
  .chips li::before{content:"✓";color:var(--accent);font-weight:800;margin-right:7px}

  /* sections */
  .section{padding:72px 0}
  .section--tint{background:var(--tint)}
  .section-head{max-width:620px;margin:0 auto 44px;text-align:center}
  .grid{display:grid;gap:20px;grid-template-columns:repeat(auto-fit,minmax(280px,1fr))}
  .card{background:#fff;border:1px solid var(--line);border-radius:var(--radius);padding:26px;transition:box-shadow .16s ease,transform .16s ease}
  .card:hover{box-shadow:0 14px 34px -18px rgba(16,24,40,.34);transform:translateY(-2px)}
  .ico{width:30px;height:30px;stroke:var(--brand);stroke-width:1.9;fill:none;stroke-linecap:round;stroke-linejoin:round;margin-bottom:14px}
  .card p{margin:0;color:var(--muted)}

  /* split */
  .split{display:grid;gap:36px;grid-template-columns:1fr}
  @media(min-width:880px){.split{grid-template-columns:1.05fr .95fr;align-items:start}}
  .panel{background:#fff;border:1px solid var(--line);border-radius:var(--radius);padding:28px}
  .hours{list-style:none;margin:0;padding:0}
  .hours li{display:flex;justify-content:space-between;gap:16px;padding:9px 0;border-bottom:1px solid var(--line);font-size:.95rem}
  .hours li:last-child{border-bottom:0}
  .hours span:first-child{font-weight:600}
  .hours span:last-child{color:var(--muted)}

  /* rating */
  .stars{font-size:1.7rem;letter-spacing:.12em;color:var(--accent)}
  .star--off{color:#d3d8e2}
  .rating-line{font-size:1.05rem;margin-top:8px}

  /* contact */
  .contact-row{display:flex;flex-direction:column;gap:2px;padding:15px 0;border-bottom:1px solid var(--line);text-decoration:none;color:inherit}
  .contact-row:last-of-type{border-bottom:0}
  .contact-label{font-size:.76rem;text-transform:uppercase;letter-spacing:.07em;font-weight:700;color:var(--muted)}
  .contact-value{font-size:1.08rem;font-weight:650;color:var(--ink)}
  a.contact-row:hover .contact-value{color:var(--brand)}
  .field{margin-bottom:14px;display:flex;flex-direction:column;gap:6px}
  .field label{font-weight:650;font-size:.9rem}
  .field input,.field textarea{font:inherit;padding:12px 14px;border:1px solid var(--line);border-radius:10px;background:#fff;width:100%}
  .field input:focus,.field textarea:focus{outline:2px solid var(--brand);outline-offset:1px;border-color:var(--brand)}
  .form-note{font-size:.84rem;color:var(--muted);margin:10px 0 0;text-align:center}

  /* cta band */
  .band{background:var(--ink);color:#fff;padding:56px 0;text-align:center}
  .band h2{color:#fff}
  .band p{color:rgba(255,255,255,.78);max-width:52ch;margin-inline:auto}

  /* footer */
  footer{background:#0b0f16;color:rgba(255,255,255,.66);padding:44px 0;font-size:.92rem}
  footer a{color:#fff;text-decoration:none}
  footer a:hover{text-decoration:underline}
  .foot{display:flex;flex-wrap:wrap;gap:20px;justify-content:space-between;align-items:center}

  /* unfilled placeholder - deliberately loud so it cannot ship unnoticed */
  .todo{background:#fff3bf;color:#7a4b00;padding:2px 7px;border-radius:5px;font-weight:650;box-shadow:inset 0 0 0 1px #e8c33c}

  @media (prefers-reduced-motion:reduce){
    *{animation:none!important;transition:none!important;scroll-behavior:auto!important}
  }
</style>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>

<header>
  <div class="wrap bar">
    <a class="brand" href="#top"><span class="mark">${escapeHtml(initials)}</span><span class="name">${escapeHtml(name)}</span></a>
    <nav aria-label="Main">
      <a href="#services">Services</a>
      <a href="#about">About</a>
      <a href="#visit">Hours &amp; Location</a>
      <a href="#contact">Contact</a>
    </nav>
    <a class="btn btn--primary" href="${escapeHtml(telHref)}">${
      phone
        ? `<span class="call-full">Call ${escapeHtml(formatPhone(lead.phone || phone))}</span><span class="call-short">Call</span>`
        : 'Get in touch'
    }</a>
  </div>
</header>

<main id="main">
<section class="hero" id="top">
  <div class="wrap">
    <span class="eyebrow">${escapeHtml(lead.category || 'Local business')}${lead.city ? ` · ${escapeHtml(lead.city)}` : ''}</span>
    <h1>${escapeHtml(name)}</h1>
    <p class="lead"><strong>${escapeHtml(tagline)}.</strong> ${escapeHtml(theme.intro)}</p>
    <div class="cta-row">
      <a class="btn btn--primary" href="${escapeHtml(telHref)}">${phone ? 'Call now' : 'Contact us'}</a>
      <a class="btn btn--ghost" href="#contact">Request a free quote</a>
    </div>
    <ul class="chips">${trustHtml}</ul>
  </div>
</section>

<section class="section" id="services" aria-labelledby="services-h">
  <div class="wrap">
    <div class="section-head">
      <h2 id="services-h">What we do</h2>
      <p class="muted">Straightforward service for ${escapeHtml(serviceArea)} and the surrounding area.</p>
    </div>
    <div class="grid">${servicesHtml}</div>
  </div>
</section>

<section class="section section--tint" id="about" aria-labelledby="about-h">
  <div class="wrap split">
    <div>
      <h2 id="about-h">About ${escapeHtml(name)}</h2>
      <p>${escapeHtml(theme.intro)}</p>
      <p>${todo('two or three sentences about your story - how long you have been going, who you serve, what you are known for')}</p>
      <a class="btn btn--outline" href="#contact">Get a free quote</a>
    </div>
    <div class="panel">
      <h3>Why customers choose us</h3>
      <ul class="hours">
        ${theme.trust.map((item) => `<li><span>${escapeHtml(item)}</span><span>✓</span></li>`).join('')}
      </ul>
    </div>
  </div>
</section>

${ratingHtml}

<section class="section" id="visit" aria-labelledby="visit-h">
  <div class="wrap split">
    <div class="panel">
      <h3>Opening hours</h3>
      ${hoursBlock(lead)}
    </div>
    <div class="panel">
      <h3>Where to find us</h3>
      <p class="muted">${addressLine(lead) ? escapeHtml(addressLine(lead)) : todo('your address or service area')}</p>
      <a class="btn btn--outline" href="${escapeHtml(mapsHref(lead))}" target="_blank" rel="noopener">Open in Maps</a>
    </div>
  </div>
</section>

<section class="band" aria-labelledby="band-h">
  <div class="wrap">
    <h2 id="band-h">Need help today?</h2>
    <p>Tell us what is going on and we will give you a straight answer on cost and timing.</p>
    <div class="cta-row" style="justify-content:center">
      <a class="btn btn--primary" href="${escapeHtml(telHref)}">${phone ? `Call ${escapeHtml(formatPhone(lead.phone || phone))}` : 'Contact us'}</a>
      <a class="btn btn--ghost" href="#contact">Send a message</a>
    </div>
  </div>
</section>

<section class="section section--tint" id="contact" aria-labelledby="contact-h">
  <div class="wrap split">
    <div>
      <h2 id="contact-h">Contact us</h2>
      <p class="muted">We answer every enquiry - usually the same day.</p>
      <div class="panel">${contactPanel(lead)}</div>
    </div>
    <div class="panel">
      <h3>Request a free quote</h3>
      ${quoteForm(lead)}
    </div>
  </div>
</section>
</main>

<footer>
  <div class="wrap foot">
    <div>
      <strong style="color:#fff">${escapeHtml(name)}</strong><br>
      ${escapeHtml(addressLine(lead))}${phone ? `<br><a href="${escapeHtml(telHref)}">${escapeHtml(formatPhone(lead.phone || phone))}</a>` : ''}
    </div>
    <div>&copy; ${year} ${escapeHtml(name)}. All rights reserved.</div>
  </div>
</footer>

<script type="application/ld+json">
${jsonLd(lead, { siteUrl: opts.siteUrl })}
</script>
</body>
</html>
`;
}

function siteSlug(lead) {
  return slugify(`${lead.name}-${lead.city || ''}`);
}

module.exports = { renderSite, siteSlug };
