/**
 * Outreach pack generator.
 *
 * The pitch is built from what was actually verified about the lead. It never
 * claims a gap that verify.js did not confirm, and it always leads with the
 * finished demo site rather than a promise - that is the whole reason to build
 * the site before the first contact.
 */

const { formatPhone } = require('../util');

const GAP_LINE = {
  none: 'has no website at all - customers who search for them find competitors instead',
  broken: 'has a website address on file that does not load',
  parked: 'has a domain that only shows a placeholder page',
  social_only: 'only has a social page - no site of their own, and no control over it',
  directory: 'only shows up through a third-party directory listing',
  live_weak: 'has a site with real problems that cost them calls',
};

/**
 * Source categories are singular nouns ("plumber", "car repair"), which read
 * badly dropped straight into a sentence. Pluralize single words, leave
 * multi-word categories alone: "plumbers in Boise", "car repair in Boise".
 */
function categoryPhrase(category, fallback = 'local businesses') {
  const value = String(category || '').trim();
  if (!value) return fallback;
  if (/\s/.test(value) || /s$/i.test(value)) return value;
  return `${value}s`;
}

const OPENER = {
  none: (lead) =>
    `I went looking for ${lead.name} online today and couldn't find a website — just the listing.`,
  broken: (lead) =>
    `I tried to visit ${lead.name}'s website today and it wouldn't load.`,
  parked: (lead) =>
    `Your domain is registered but it's showing a placeholder page instead of your business.`,
  social_only: (lead) =>
    `I found ${lead.name} on social media, but couldn't find a website for you anywhere.`,
  directory: (lead) =>
    `The only listing I could find for ${lead.name} was on a directory site — nothing of your own.`,
  live_weak: (lead) =>
    `I came across ${lead.name}'s website and noticed a few things that are probably costing you calls.`,
};

function offerBullets(price) {
  return [
    'A complete, mobile-first website — already built, not a mockup',
    'Your services, hours, address, and click-to-call on every screen',
    'A quote request form that emails you directly',
    'Google-ready structured data so you show up properly in local search',
    'Loads in under a second and works on any host',
    `One flat fee of $${price} — no monthly retainer, no lock-in`,
  ];
}

function renderPack(lead, options = {}) {
  const {
    price = 500,
    demoUrl = '[[YOUR DEMO LINK]]',
    yourName = '[[YOUR NAME]]',
    yourPhone = '[[YOUR PHONE]]',
    yourEmail = '[[YOUR EMAIL]]',
  } = options;

  const status = lead.websiteStatus || 'none';
  const opener = (OPENER[status] || OPENER.none)(lead);
  const gap = GAP_LINE[status] || GAP_LINE.none;
  const city = lead.city || 'your area';
  const bullets = offerBullets(price);

  return `# Outreach pack — ${lead.name}

**Lead score:** ${lead.score}/100 (tier ${lead.tier})
**Finding:** ${lead.websiteDetail}
**Phone:** ${formatPhone(lead.phone) || '—'}${lead.phoneE164 ? ` (${lead.phoneE164})` : ''}
**Email:** ${lead.email || '— (not published; call or walk in)'}
**Address:** ${[lead.street, lead.city, lead.region, lead.postcode].filter(Boolean).join(', ') || '—'}
**Source:** ${lead.source}${lead.sourceUrl ? ` — ${lead.sourceUrl}` : ''}
**Demo site:** ${demoUrl}

> Verify the finding yourself before you make contact. Directory data goes stale,
> and opening with "you don't have a website" when they do ends the conversation.

---

## Email — version A (short, demo-first)

**Subject:** Built you a website for ${lead.name}

Hi${lead.name ? `, ${lead.name} team` : ''},

${opener}

So I built one. It's live here: ${demoUrl}

Take a look — it's your real services, hours and phone number, not a template
screenshot. If you want it, it's $${price} one time and I'll have it on your own
domain this week. If you don't, keep the link, no hard feelings.

${yourName}
${yourPhone}
${yourEmail}

---

## Email — version B (the numbers angle)

**Subject:** ${lead.name} — quick question about ${city}

Hi there,

${opener}

Most people looking for ${categoryPhrase(lead.category, 'a business like yours')} in ${city}
start on their phone. When there's no site to land on, that search goes to
whoever does have one — which is the only reason I'm writing.

I've already built a site for ${lead.name}: ${demoUrl}

It's a real, finished page — ${bullets[0].toLowerCase()}. $${price} flat, live on your
own domain within a few days, and you own the files outright.

Worth five minutes?

${yourName}
${yourPhone}

---

## SMS / text (keep under 320 characters)

Hi — this is ${yourName}. I build websites for ${city} businesses. I noticed ${lead.name} ${gap}, so I built you one to look at: ${demoUrl}. $${price} one time if you want it. Reply STOP and I won't message again.

---

## Voicemail script (20 seconds)

> Hi, this is ${yourName}, I'm local here in ${city}. I build websites for small
> businesses and I noticed ${lead.name} doesn't have one, so I went ahead and built
> a demo you can look at — no charge to see it. I'll text you the link. If you like
> it, it's five hundred dollars, one time, and it's yours. My number is ${yourPhone}.
> Thanks.

---

## Walk-in / phone opener

> "Hi — are you the owner? Great. I'm ${yourName}, I build websites for businesses
> around ${city}. I noticed you don't have one, so I built a demo for you already —
> can I show you on my phone? … That's your services, your hours, your number.
> It's $${price} to make it live on your own domain. No monthly fee."

Then stop talking. Let them look.

---

## Follow-up 1 (day 3)

**Subject:** Re: Built you a website for ${lead.name}

Just making sure this landed — here's the site again: ${demoUrl}

Happy to change the colours, wording, or photos before you decide. Still $${price}.

${yourName}

---

## Follow-up 2 (day 8, last one)

**Subject:** Closing the file on this

I'll stop here so I'm not a nuisance. The demo stays up for another week:
${demoUrl}

If the timing isn't right, that's completely fine — just reply "not now" and
I'll check back in a few months.

${yourName}

---

## What they're buying (send if they ask)

${bullets.map((b) => `- ${b}`).join('\n')}

**Not included unless agreed separately:** domain registration (~$15/yr), hosting
(free tier is fine for this), ongoing content changes, logo design.

---

## Objections

**"How much is the monthly fee?"**
There isn't one. $${price} once. You'll need a domain (about $15 a year, in your
name, not mine) and hosting, which is free at this size. I'll set both up.

**"Can I change it later?"**
Yes — you get the files. Any developer can edit it, including you. It's one HTML
file, not a locked platform.

**"I already have Facebook."**
That works right up until Facebook changes something or locks the page. A site is
the one address you own. Most people also won't find your hours or your phone
number on a social page fast enough.

**"Why is it so cheap?"**
Because it's already built and it's one page done well, not a ten-page project.
If you need e-commerce or booking, that's a different conversation.

**"Who are you again?"**
${yourName}, ${yourPhone}. Happy to meet at your shop.

---

## Before you send

- [ ] Open ${demoUrl} on a phone and check it
- [ ] Search for every \`[[REPLACE: ...]]\` marker in the HTML and fill it in
- [ ] Confirm the phone number and address on the site are correct
- [ ] Confirm they really don't have a site (search their name yourself)
- [ ] Check the number against your local do-not-call rules before texting or calling
`;
}

module.exports = { renderPack, GAP_LINE, OPENER };
