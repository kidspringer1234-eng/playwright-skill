'use strict';

/**
 * Outreach drafts.
 *
 * The pitch is deliberately "here is the finished thing" rather than "would you
 * like a website" — the site already exists by the time these are generated,
 * which is the whole advantage of this workflow.
 *
 * Cold outreach is regulated. Every email draft carries a physical-address line
 * and an opt-out, which is what CAN-SPAM requires of commercial email in the US;
 * the SMS draft is marked for consent because cold texting is restricted under
 * the TCPA and is not the same risk profile as email. Check the rules where you
 * and the recipient are before sending anything.
 */

const { resolvePack } = require('./categories');
const { escapeHtml } = require('./site');

const DEFAULT_SELLER = {
  name: 'Your Name',
  business: 'Your Web Studio',
  phone: '(555) 555-0100',
  email: 'you@example.com',
  address: '123 Main St, Your City, ST 00000',
  price: 500,
};

function sellerWith(overrides = {}) {
  return { ...DEFAULT_SELLER, ...overrides };
}

function firstNameGuess(lead) {
  // Many owner-operated businesses are named after the owner ("Rosa's Cuts").
  const possessive = lead.name.match(/^([A-Z][a-z]{2,})['’]s\b/);
  return possessive ? possessive[1] : null;
}

function greeting(lead) {
  const name = lead.contactName || firstNameGuess(lead);
  return name ? `Hi ${name},` : `Hi there,`;
}

/** The concrete, checkable reason this business is losing work without a site. */
function painPoint(lead) {
  const pack = resolvePack(lead.tags || {});
  const city = lead.city || 'your area';

  const byPack = {
    trades: `When someone in ${city} searches for your trade at 9pm with a problem, the shops with a website get the call. Right now you are not in that list.`,
    landscaping: `Homeowners in ${city} price out three companies before they call one. Without a site you get compared on nothing but price.`,
    auto: `People check a shop out before they trust it with their car. With nothing to check, they default to the dealership.`,
    dental: `Nearly every new patient looks a practice up before booking. If there is nothing to find, they book the practice they can see.`,
    medical: `New patients look you up before they call. An empty search result costs you the appointment.`,
    restaurant: `The first thing anyone asks is "are they open and what do they serve?" If the answer is not one tap away, they pick somewhere else.`,
    cafe: `Most people decide where to get coffee on their phone, on the way. You are not in that decision right now.`,
    salon: `New clients look for photos and prices before they book a first appointment. There is nothing for them to find.`,
    fitness: `People shop three gyms before walking into one. Without a site you are not on the shortlist.`,
    childcare: `No parent picks childcare without looking it up first. You are invisible at exactly the moment they are deciding.`,
    professional: `Clients check credibility before they call a professional. An empty search looks like a risk.`,
    pet: `Pet owners research before trusting anyone with their animal. There is nothing about you to find.`,
    lodging: `Guests booking direct save you the booking-site commission — but only if there is a direct site to book on.`,
  };

  return (
    byPack[pack.key] ||
    `When people in ${city} search for what you do, they find your competitors' websites and a directory listing for you. That is the whole gap.`
  );
}

function emailDraft(lead, sellerInput = {}, options = {}) {
  const seller = sellerWith(sellerInput);
  const previewUrl = options.previewUrl || '[paste your preview link here]';
  const city = lead.city || 'town';

  const subjects = [
    `I built ${lead.name} a website — take a look`,
    `${lead.name}: a website, already finished`,
    `Made you a site for ${lead.name} (free to look at)`,
  ];

  const body = `${greeting(lead)}

I run a small web studio here in ${city}. I noticed ${lead.name} does not have a website, so rather than pitch you on one, I went ahead and built it:

${previewUrl}

It has your phone number, hours and location on it, a tap-to-call button that works on a phone, and a section for what you do. Nothing is live yet and you are under no obligation — I would rather show you the thing than describe it.

${painPoint(lead)}

If you like it, it is $${seller.price} one time and it is yours: I put it on your own domain, hand you the files, and you own it outright. No monthly fee to me. If you do not like it, no hard feelings and I will not chase you.

Worth five minutes on the phone? I am at ${seller.phone}.

${seller.name}
${seller.business}
${seller.phone} · ${seller.email}

—
${seller.address}
Reply "no thanks" and I will not contact you again.`;

  return { subjects, subject: subjects[0], body, to: lead.email || null };
}

function followUpDraft(lead, sellerInput = {}, options = {}) {
  const seller = sellerWith(sellerInput);
  const previewUrl = options.previewUrl || '[paste your preview link here]';

  return {
    subject: `Re: ${lead.name} website — still up if you want it`,
    body: `${greeting(lead)}

Following up once on the site I built for ${lead.name}:

${previewUrl}

Still $${seller.price}, still yours to own outright. If the timing is wrong or you are not interested, just say so and I will close the file.

${seller.name}
${seller.business}
${seller.phone}

—
${seller.address}
Reply "no thanks" and I will not contact you again.`,
  };
}

function smsDraft(lead, sellerInput = {}, options = {}) {
  const seller = sellerWith(sellerInput);
  const previewUrl = options.previewUrl || '[preview link]';

  return {
    note:
      'Only send to a business line where you have a prior relationship or clear consent — ' +
      'cold commercial SMS is restricted under the TCPA and state analogues. Email or a phone call is the safer opener.',
    body: `Hi, this is ${seller.name} — I build websites here in ${lead.city || 'town'}. I made one for ${lead.name} to show you: ${previewUrl}. $${seller.price} to own it outright, no monthly. Reply STOP to opt out.`,
  };
}

function callScript(lead, sellerInput = {}, options = {}) {
  const seller = sellerWith(sellerInput);
  const previewUrl = options.previewUrl || '[your preview link]';
  const pack = resolvePack(lead.tags || {});

  return {
    opener: `Hi, is the owner around? — My name is ${seller.name}, I build websites for local businesses here in ${lead.city || 'town'}. This is a sales call, so I will be quick: I already built ${lead.name} a website, it is finished, and I want to send you the link to look at. Can I do that?`,

    ifYes: `Great — what is the best email or number to text it to? Take a look tonight, and if you like it, it is $${seller.price} one time. I put it on your own domain and you own the whole thing. No monthly fee to me. If it is not for you, that is fine too.`,

    ifBusy: `Totally understand — when is a better time? I will call back then. Takes two minutes.`,

    voicemail: `Hi, this is ${seller.name} at ${seller.phone}. I build websites for local businesses and I actually built one for ${lead.name} already — it is done, I just want you to see it. No cost to look. Give me a call back at ${seller.phone} and I will send the link. Thanks.`,

    objections: [
      {
        objection: '"We get all our work by word of mouth."',
        response: `That is the best kind of work — this does not replace it. What it does is catch the people your customers refer you to, who then look you up and find nothing. The referral still comes from them; the site just keeps it from leaking.`,
      },
      {
        objection: '"We have a Facebook page."',
        response: `That is a good start, and I would link it. The difference is a Facebook page ranks badly in search and you do not own it — if the page is restricted tomorrow, your business disappears with it. This is yours.`,
      },
      {
        objection: '"How much is it monthly?"',
        response: `Nothing to me. It is $${seller.price} once. You will pay a domain registrar about $15 a year and hosting is free at the size you need. I will set both up with you and they are in your name.`,
      },
      {
        objection: '"$500 is too much."',
        response: `Fair — so let us do the maths on one job. What is an average ${pack.key === 'restaurant' || pack.key === 'cafe' ? 'week of covers' : 'customer'} worth to you? If this brings in ${pack.ticket >= 3 ? 'one job' : 'a handful of customers'} it has paid for itself. And it is a one-time cost, not a subscription.`,
      },
      {
        objection: '"Send me some information."',
        response: `Happy to — it is a link, not a brochure: ${previewUrl}. That is your actual site, already built. Can I call you Thursday after you have had a look?`,
      },
      {
        objection: '"Who are you again / is this a scam?"',
        response: `Fair question. I am local, here is my number: ${seller.phone}. Nothing is live, I have not registered anything in your name, and I am not asking for a card. The link just shows you what I made.`,
      },
    ],
  };
}

/** A printable one-page proposal to leave behind or attach. */
function proposalHtml(lead, sellerInput = {}, options = {}) {
  const seller = sellerWith(sellerInput);
  const pack = resolvePack(lead.tags || {});
  const previewUrl = options.previewUrl || '#';
  const accent = pack.palette.accent;
  const today = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const included = [
    'A complete website, built and ready — not a mock-up',
    'Your phone number, hours and address, with tap-to-call on mobile',
    'Works properly on phones, tablets and desktop',
    'Search-engine basics: page titles, descriptions and local business markup',
    'Setup on your own domain name, registered in your name',
    'Handover of every file — you own the site outright',
    'One round of changes after you have seen it live',
  ];

  const notIncluded = [
    'Domain registration fee (about $15/year, paid by you, in your name)',
    'Ongoing content updates after the first round of changes',
    'Photography — send me your photos and I will place them',
    'Online ordering, booking systems or payments (quoted separately)',
  ];

  const li = (items) =>
    items.map((item) => `<li>${escapeHtml(item)}</li>`).join('\n      ');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Website proposal — ${escapeHtml(lead.name)}</title>
<style>
  :root { --accent: ${accent}; --ink: #1a1a1a; --muted: #666; --line: #e5e5e5; }
  * { box-sizing: border-box; }
  body {
    margin: 0; padding: 2.5rem 1.5rem 4rem;
    font: 16px/1.6 system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    color: var(--ink); background: #fff;
  }
  .sheet { max-width: 720px; margin-inline: auto; }
  .head { border-bottom: 3px solid var(--accent); padding-bottom: 1.25rem; margin-bottom: 2rem; }
  .eyebrow { text-transform: uppercase; letter-spacing: .12em; font-size: .72rem; font-weight: 700; color: var(--accent); }
  h1 { font-size: 1.9rem; margin: .4rem 0 .3rem; letter-spacing: -.02em; }
  h2 { font-size: 1.05rem; margin: 2rem 0 .75rem; letter-spacing: -.01em; }
  .meta { color: var(--muted); font-size: .9rem; }
  ul { padding-left: 1.15rem; margin: 0; }
  li { margin-bottom: .45rem; }
  .price {
    display: flex; flex-wrap: wrap; align-items: baseline; gap: .75rem;
    background: #fafafa; border: 1px solid var(--line); border-left: 4px solid var(--accent);
    border-radius: 8px; padding: 1.25rem 1.5rem; margin: 2rem 0;
  }
  .price strong { font-size: 2.1rem; letter-spacing: -.03em; }
  .price span { color: var(--muted); font-size: .92rem; }
  .cta { display: inline-block; background: var(--accent); color: #fff; text-decoration: none;
         padding: .8rem 1.5rem; border-radius: 999px; font-weight: 600; margin-top: .5rem; }
  .cols { display: grid; gap: 2rem; grid-template-columns: 1fr; }
  .foot { margin-top: 3rem; padding-top: 1.5rem; border-top: 1px solid var(--line); color: var(--muted); font-size: .87rem; }
  @media (min-width: 640px) { .cols { grid-template-columns: 1fr 1fr; } }
  @media print { body { padding: 0; } .cta { display: none; } }
</style>
</head>
<body>
<div class="sheet">
  <div class="head">
    <p class="eyebrow">Website proposal</p>
    <h1>${escapeHtml(lead.name)}</h1>
    <p class="meta">Prepared by ${escapeHtml(seller.business)} · ${escapeHtml(today)}</p>
  </div>

  <p>
    ${escapeHtml(painPoint(lead))}
  </p>
  <p>
    The site is already built. Look at it before you decide anything:
    <a href="${escapeHtml(previewUrl)}">${escapeHtml(previewUrl)}</a>
  </p>

  <div class="price">
    <strong>$${seller.price}</strong>
    <span>one time · no monthly fee · you own the site and the domain</span>
  </div>

  <div class="cols">
    <div>
      <h2>What is included</h2>
      <ul>
      ${li(included)}
      </ul>
    </div>
    <div>
      <h2>What is not included</h2>
      <ul>
      ${li(notIncluded)}
      </ul>
    </div>
  </div>

  <h2>How it works</h2>
  <ul>
    <li><strong>1.</strong> You look at the preview and tell me what to change.</li>
    <li><strong>2.</strong> We pick a domain name and register it in your name.</li>
    <li><strong>3.</strong> I put the site live, usually the same week.</li>
    <li><strong>4.</strong> You pay the $${seller.price} once it is live and you are happy with it.</li>
    <li><strong>5.</strong> I hand you every file. If you ever want someone else to take it over, they can.</li>
  </ul>

  <p><a class="cta" href="tel:${escapeHtml(seller.phone.replace(/[^\d+]/g, ''))}">Call ${escapeHtml(seller.name)} — ${escapeHtml(seller.phone)}</a></p>

  <div class="foot">
    ${escapeHtml(seller.name)} · ${escapeHtml(seller.business)}<br>
    ${escapeHtml(seller.phone)} · ${escapeHtml(seller.email)}<br>
    ${escapeHtml(seller.address)}
  </div>
</div>
</body>
</html>
`;
}

/** Everything for one lead, as plain text plus the proposal document. */
function buildOutreach(lead, seller = {}, options = {}) {
  const email = emailDraft(lead, seller, options);
  const followUp = followUpDraft(lead, seller, options);
  const sms = smsDraft(lead, seller, options);
  const call = callScript(lead, seller, options);

  const text = `${'='.repeat(72)}
OUTREACH PACK — ${lead.name}
${lead.category}${lead.city ? ` · ${lead.city}` : ''}${lead.phone ? ` · ${lead.phone}` : ''}
Lead score: ${lead.score}/100 · Verification: ${lead.verification ? lead.verification.status : 'unverified'}
${'='.repeat(72)}

--- EMAIL ---------------------------------------------------------------
To: ${email.to || '[no public email — call instead, or find it on their social page]'}
Subject: ${email.subject}

Alternate subjects:
  - ${email.subjects[1]}
  - ${email.subjects[2]}

${email.body}

--- FOLLOW-UP (send 4-5 days later, once) --------------------------------
Subject: ${followUp.subject}

${followUp.body}

--- SMS -----------------------------------------------------------------
NOTE: ${sms.note}

${sms.body}

--- PHONE SCRIPT --------------------------------------------------------
OPENER
${call.opener}

IF THEY SAY YES
${call.ifYes}

IF THEY ARE BUSY
${call.ifBusy}

VOICEMAIL
${call.voicemail}

OBJECTIONS
${call.objections.map((o) => `  ${o.objection}\n    -> ${o.response}`).join('\n\n')}

--- BEFORE YOU SEND -----------------------------------------------------
  * Confirm the business is still open and the phone number works.
  * Re-read the site for anything it claims that you cannot verify.
  * Keep the physical address and opt-out line in the email — that is what
    CAN-SPAM requires of commercial email in the US.
  * If they say no, mark them dead and do not email them again.
`;

  return { email, followUp, sms, call, text, proposalHtml: proposalHtml(lead, seller, options) };
}

module.exports = {
  buildOutreach,
  emailDraft,
  followUpDraft,
  smsDraft,
  callScript,
  proposalHtml,
  painPoint,
  DEFAULT_SELLER,
};
