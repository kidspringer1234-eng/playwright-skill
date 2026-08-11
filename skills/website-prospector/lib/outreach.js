// outreach.js — generate the sales collateral that turns a built site into $500.
//
// Compliance notes baked into the templates:
//  * Email includes a real sender identity, a physical address slot and an
//    opt-out line (US CAN-SPAM / UK PECR / EU GDPR legitimate-interest basics).
//  * SMS is marked as manual-send only. Automated marketing texts to numbers
//    you have no prior relationship with are restricted under the TCPA and
//    equivalents — send these by hand, to business lines, or not at all.
//  * The preview site carries an "unofficial preview" banner until sold.

const money = (n) => `$${Number(n).toLocaleString('en-US')}`;

/**
 * @param {object} p prospect
 * @param {object} opts {price, agency:{name,person,phone,email,address,site}, previewUrl}
 */
function outreachPack(p, opts = {}) {
  const price = opts.price || 500;
  const a = Object.assign(
    {
      name: '[YOUR BUSINESS NAME]',
      person: '[YOUR NAME]',
      phone: '[YOUR PHONE]',
      email: '[YOUR EMAIL]',
      address: '[YOUR MAILING ADDRESS — required on commercial email]',
      site: '[YOUR WEBSITE]',
    },
    opts.agency || {}
  );
  const preview = opts.previewUrl || '[PREVIEW LINK]';
  const area = p.address.city || 'your area';
  const label = p.categoryLabel.toLowerCase();

  // The whole pitch rests on one fact: the site already exists. Lead with it.
  const emailSubject = `I built ${p.name} a website — have a look before I bin it`;

  const email = `Subject: ${emailSubject}

Hi${p.ownerName ? ` ${p.ownerName}` : ''},

I'm ${a.person} — I build websites for ${label}s around ${area}.

I noticed ${p.name} doesn't have a website${p.social.facebook ? ', just a Facebook page' : ''}, so rather than send you a sales pitch I went ahead and built one:

  ${preview}

It's live, it works on phones, your phone number is a tap-to-call button on
every screen, and it's set up so you show up when someone searches
"${label} near me" in ${area}.

If you like it, it's ${money(price)} one time and I'll have it on your own
domain within 48 hours. That's yours to keep — no monthly fee to me, no
lock-in, and I'll hand you the login.

If you don't like it, no hard feelings — reply "no thanks" and I'll take
the preview down today.

${a.person}
${a.name}
${a.phone} · ${a.email}
${a.address}

You received this because ${p.name} is a local business listed publicly in
${area}. Reply with "unsubscribe" and I won't contact you again.`;

  const followUp = `Subject: Re: ${emailSubject}

Hi${p.ownerName ? ` ${p.ownerName}` : ''},

Quick follow-up — the preview of the ${p.name} site is still up:

  ${preview}

Two things people usually ask:

  * "Is there a monthly fee?" No. ${money(price)} once. Hosting runs about
    $0-15/month depending on the option you pick, paid directly by you, and
    I'll set it up either way.
  * "What if I want changes?" Text me what you want changed and I'll do it
    before you pay a penny.

If it's not for you just say so and I'll delete it.

${a.person} · ${a.phone}`;

  const callScript = `CALL SCRIPT — ${p.name}${p.phone ? ` (${p.phone})` : ''}
Best time to call: mid-morning or mid-afternoon. Avoid the lunch rush.

OPENER
  "Hi, is the owner around? ... Hi, my name's ${a.person}, I'm local — I'm not
   selling advertising, I promise. I build websites for ${label}s around
   ${area}, and I noticed ${p.name} doesn't have one. So I actually went and
   built you one already. Can I text or email you the link and you can tell
   me if you hate it?"

  [Get the email or mobile. That's the whole goal of call #1. Nothing else.]

IF "WE DON'T NEED A WEBSITE"
  "Fair enough — plenty of businesses do fine without one. The only reason I
   mention it is when someone searches '${label} ${area}' on their phone, the
   shops with a site show up and the ones without don't. Have a look at it,
   it costs you nothing to look."

IF "HOW MUCH?"
  "${money(price)}, one time, and it's yours. No monthly fee to me. Look at it
   first though — if you don't like it there's nothing to talk about."

IF "WHO ELSE HAVE YOU DONE?"
  ${'"[NAME 1-2 REAL PAST CLIENTS OR SAY: You would be my newest — that is why the price is ' + money(price) + ' and why I built it before asking you for anything.]"'}

CLOSE
  "Great — I'll send it to [email/number] in the next few minutes. I'll give
   you a ring Thursday to see what you think. Sound alright?"

  [Log the callback in your CRM. The callback is where the money is made.]`;

  const sms = `SMS (send manually, business lines only — do not bulk-send)

Hi, this is ${a.person} — I build websites for local ${label}s. I made one
for ${p.name} to show you what it'd look like: ${preview}
Free to look at. If you like it it's ${money(price)} to own it. Reply STOP and
I won't message again.`;

  const proposal = `ONE-PAGE PROPOSAL — ${p.name}
Prepared by ${a.name} · ${new Date().toISOString().slice(0, 10)}

WHAT YOU GET FOR ${money(price)}
  1. The website you've already seen, live on your own domain
  2. Mobile-first design — over half of local searches happen on a phone
  3. Tap-to-call button on every screen, so a visitor is one tap from you
  4. Contact form delivered to your inbox
  5. Google-ready local listing data (name, address, phone, hours, map)
  6. Your business set up correctly in search results with LocalBusiness markup
  7. Loads in under a second — no bloat, no plugins to break
  8. Handover: you own the files and the domain. No lock-in.

TIMELINE
  Day 1     You approve the copy and send photos + your logo
  Day 2     Site goes live on your domain
  Day 3-7   Two rounds of tweaks included, free

WHAT'S NOT INCLUDED (so there are no surprises)
  * Domain registration: ~$12-15/year, paid by you, in your name
  * Hosting: $0-15/month depending on the option you choose
  * Ongoing changes after the first week: [YOUR HOURLY RATE] or a
    [YOUR MONTHLY RATE]/month care plan if you'd rather not touch it

PAYMENT
  ${money(price)} total. ${money(Math.round(price / 2))} to start, ${money(price - Math.round(price / 2))} when it goes live.
  [PAYMENT LINK / BANK DETAILS]

ACCEPTED BY ______________________  DATE ____________

${a.name} · ${a.person} · ${a.phone} · ${a.email}`;

  return { emailSubject, email, followUp, callScript, sms, proposal, price };
}

module.exports = { outreachPack };
