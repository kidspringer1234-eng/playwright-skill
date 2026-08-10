/**
 * Outreach copy and paperwork, filled in per prospect.
 *
 * The tone is deliberately plain: short sentences, one ask, no marketing
 * language. Owners of businesses without websites are busy and sceptical.
 */

import { getNiche } from './niches.mjs';

export const DEFAULT_SELLER = {
  name: '[Your name]',
  business: '[Your business name]',
  phone: '[Your phone]',
  email: '[your@email.com]',
  price: 500,
  currency: '$',
  hosting: 45,
  demoBase: '',
};

const money = (seller, amount) => `${seller.currency}${amount}`;

function demoLink(seller, slug) {
  if (!seller.demoBase) return '[paste your demo link here]';
  return `${seller.demoBase.replace(/\/$/, '')}/${slug}/`;
}

/** The single line that makes the pitch concrete for this specific business. */
function hook(p) {
  const niche = getNiche(p.niche);
  const where = p.city ? ` in ${p.city}` : ' near you';
  if (niche.emergency) return `When someone${where} has an emergency at 9pm, they search on their phone. Right now they find your competitors.`;
  if (niche.booking) return `Most people${where} want to check your prices and book without phoning. Right now they cannot.`;
  if (niche.menu) return `People check the menu before they decide where to eat. Right now yours is not online.`;
  return `When someone${where} searches for what you do, the businesses with websites get the call.`;
}

export function renderOutreach(p, seller = DEFAULT_SELLER, slug = '') {
  const link = demoLink(seller, slug);
  const firstName = '[owner first name]';
  const trade = getNiche(p.niche).label.toLowerCase();
  const city = p.city || 'the area';
  const price = money(seller, seller.price);

  // Only claim what the generated site actually contains for this prospect.
  const onIt = ['your services', p.phone && 'your phone number', p.hours && 'your opening hours', p.address && 'directions to you']
    .filter(Boolean);
  const contents = onIt.length > 1
    ? `${onIt.slice(0, -1).join(', ')} and ${onIt[onIt.length - 1]}`
    : onIt[0];

  return `# Outreach - ${p.name}

**Phone:** ${p.phone || '(none listed - visit in person)'}
**Email:** ${p.email || '(none listed - call or walk in)'}
**Address:** ${p.address || '(not listed)'}
**Demo site:** ${link}

---

## 1. Cold email (send first if you have an address)

**Subject:** I built ${p.name} a website - have a look

Hi ${firstName},

I build websites for ${trade} businesses in ${city}. I noticed ${p.name} does not have one, so I went ahead and built you a page to show you what it would look like:

${link}

It has ${contents} on it, and it works properly on a phone. Nothing is live yet - it is just sitting on my server.

If you like it, it is ${price} one-off and I will have it live on your own domain this week. If not, no hard feelings, just tell me and I will take it down.

${seller.name}
${seller.business}
${seller.phone}

---

## 2. Follow-up email (3 days later, reply to your own email)

**Subject:** Re: I built ${p.name} a website - have a look

Hi ${firstName}, just making sure this reached you - the demo is still up at ${link}.

${hook(p)}

Happy to walk you through it on the phone for five minutes, or I can drop by. Either is fine.

${seller.name} - ${seller.phone}

---

## 3. Final email (7 days later)

**Subject:** Taking the ${p.name} site down

Hi ${firstName}, I am going to take the demo down at the end of the week to keep things tidy.

If you want it, reply "keep it" and I will get it live for ${price}. If the timing is wrong, tell me when to check back and I will leave you alone until then.

${seller.name}

---

## 4. Text message (best response rate - keep it this short)

> Hi, is this ${p.name}? I'm ${seller.name}, I build websites for ${trade} businesses in ${city}. I made you a sample one - ${link} - have a look and tell me if you want it. No charge to look.

---

## 5. Phone script

**Opening (get past the first five seconds):**
> "Hi, is the owner in? ... Hi ${firstName}, my name's ${seller.name}. I'm not selling anything over the phone - I build websites for ${trade} businesses around ${city}, and I've already built one for you as a sample. I just want to send you the link. What's the best number or email to send it to?"

**If they ask what it costs:**
> "${price} one-off, and that's the whole thing - built, live on your own domain, works on phones. Hosting after that is about ${money(seller, seller.hosting)} a year. Have a look at the sample first, then decide."

**If they say "I get all my work by word of mouth":**
> "That's the best kind of work. The site's for the ones who hear your name from a friend, then look you up before they call. Right now they find nothing. Takes two minutes to look at what I made."

**If they say "I have a Facebook page":**
> "That's a good start${p.social ? " - I saw it" : ''}. The site is where people land when they google you, and it shows your hours and phone number without them needing a Facebook account. They work well together."

**If they say "send me some information":**
> "Will do - the link's the information. I'll text it now. Can I call you Thursday once you've had a look?"

---

## 6. Walk-in script (best for trades and shops)

Go in at a quiet hour. Ask for the owner by name if you know it. Have the site open on your phone, already loaded.

> "Hi - are you the owner? I build websites for local businesses. I made one for you already, it's on my phone here. Can I show you for thirty seconds?"

Hand them the phone. Say nothing while they scroll. Then:

> "It's ${price} if you want it, live this week on your own domain. If not I'll take it down, no problem either way."

Then stop talking. The first person to speak after the price sets the price.

---

## Notes before you contact them

- ${p.phone ? `Call between ${getNiche(p.niche).emergency ? '9am and 11am - after the morning rush, before afternoon jobs' : '10am and 11:30am, or 2pm and 4pm - avoid the lunch rush'}.` : 'No phone number listed, so a walk-in is your best option.'}
- Check they really have no site before you contact them: search "${p.name} ${city}" first. Listings go stale.
- Never claim to have checked something you have not, and never invent reviews or statistics on their site.
`;
}

export function renderAgreement(p, seller = DEFAULT_SELLER) {
  const price = money(seller, seller.price);
  const today = new Date().toISOString().slice(0, 10);
  return `# Website Design Agreement

**Between:** ${seller.business} ("Designer") - ${seller.email} - ${seller.phone}
**And:** ${p.name} ("Client")${p.address ? ` - ${p.address}` : ''}
**Date:** ${today}

## 1. What the Designer will deliver

A one-page website for the Client containing: business name, description of services, opening hours, contact phone number and email, address and directions, and a contact form. The site will work on phones, tablets and desktop computers.

## 2. Price and payment

Total fee: **${price}**, covering design, build, and launch on the Client's domain.

- ${money(seller, Math.round(seller.price / 2))} due on acceptance of this agreement.
- ${money(seller, seller.price - Math.round(seller.price / 2))} due when the site is live.

Domain registration and hosting are billed separately at cost, currently about ${money(seller, seller.hosting)} per year. The Client owns the domain.

## 3. What the Client provides

Business details, service descriptions, opening hours, any logo or photographs, and one round of feedback within 7 days of seeing the draft. The Client confirms it owns or has permission to use any material it supplies.

## 4. Revisions

Two rounds of revisions are included before launch. Further changes are billed at ${money(seller, 75)} per hour, agreed in writing first.

## 5. Timeline

The site will be live within 7 days of receiving the deposit and the Client's content, whichever is later.

## 6. Ownership

On final payment, the Client owns the website content and files. The Designer may show the finished site as an example of its work.

## 7. Ongoing changes

This agreement covers the build only. Ongoing edits, hosting management and support are available at ${money(seller, 40)} per month, cancellable any time. This is optional.

## 8. Cancellation

Either party may cancel in writing. The Client pays for work completed to that point; the deposit is non-refundable once design work has begun.

---

Signed, Designer: ______________________  Date: __________

Signed, Client: ________________________  Date: __________

> Not legal advice. Have a solicitor or attorney review this before you use it regularly, and check what applies where you trade.
`;
}

export function renderInvoice(p, seller = DEFAULT_SELLER, { number = '001', deposit = false } = {}) {
  const amount = deposit ? Math.round(seller.price / 2) : seller.price;
  const today = new Date();
  const due = new Date(today.getTime() + 14 * 864e5).toISOString().slice(0, 10);
  return `# Invoice ${number}

**From:** ${seller.business}, ${seller.email}, ${seller.phone}
**To:** ${p.name}${p.address ? `, ${p.address}` : ''}
**Date:** ${today.toISOString().slice(0, 10)}
**Due:** ${due}

| Description | Amount |
| --- | ---: |
| ${deposit ? 'Website design and build - deposit (50%)' : 'One-page website: design, build and launch'} | ${money(seller, amount)} |
| **Total due** | **${money(seller, amount)}** |

Payment by bank transfer or card. Reference: ${number}.

Thank you.
`;
}

export function renderSiteReadme(p, seller, slug, checklist) {
  const niche = getNiche(p.niche);
  return `# ${p.name} - website

Generated by client-prospector. Everything is in \`index.html\`: no build step, no
dependencies, no external requests. Open it in a browser to preview.

- **Business:** ${p.name} (${niche.label})
- **Phone:** ${p.phone || 'not listed'}
- **Address:** ${p.address || 'not listed'}
- **Source listing:** ${p.osmUrl}

## Before you sell it

The generated copy is real where the data was real, and clearly marked where it
was not. Fill these in - a demo with obvious placeholder text closes worse than
one with three honest sentences:

${checklist.length ? checklist.join('\n') : '- [x] Nothing outstanding'}

Search \`data-todo\` in \`index.html\` to find each one.

**Do not invent reviews, star ratings, years in business, or job counts.** Get
them from the owner or delete the section. Fake reviews are illegal in many
places and will lose you the client on the spot.

## Deploying the demo

Fastest option, no account needed for the first look:

\`\`\`bash
npx serve .              # local preview at http://localhost:3000
\`\`\`

To put it somewhere the owner can open on their phone, drag this folder onto
[app.netlify.com/drop](https://app.netlify.com/drop) or run \`npx wrangler pages deploy .\`.
See \`references/deploy.md\` in the skill for the full walkthrough.

## After they say yes

1. Register the domain in **the client's name** with their card if possible.
2. Fill in the placeholders above with their real content.
3. Add a form endpoint (Formspree or Netlify Forms) so the contact form delivers.
4. Set the \`canonical\` link tag in \`index.html\` to the real domain.
5. Claim their Google Business Profile and add the domain - this is often worth
   more to them than the site itself, and takes ten minutes.
6. Invoice the balance: \`invoice.md\`.

Price agreed: ${seller.currency}${seller.price}.
`;
}
