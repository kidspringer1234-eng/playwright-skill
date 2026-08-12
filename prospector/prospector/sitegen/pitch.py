"""Sales assets generated alongside each site.

PITCH.md   - for you: the opening line, call script, SMS and email, plus the
             answers to the four objections you will actually hear.
HANDOVER.md - for the client, after they pay: how to host it, how to edit it,
             and what they own.

The opening line is keyed to *why* the business is a prospect. "I noticed your
website is down" and "I noticed you don't have a website" are different
conversations with different success rates, and sending the wrong one is worse
than sending nothing - it tells the owner you did not actually look.
"""

from __future__ import annotations

from ..config import Config
from ..models import Lead, WebStatus
from .copy import SiteCopy
from .themes import Theme

_OPENERS: dict[WebStatus, str] = {
    WebStatus.DEAD: (
        "I was looking for {name} online and your website isn't loading - it looks "
        "like it's been down for a while. I didn't know if you were aware."
    ),
    WebStatus.PARKED: (
        "I went looking for {name} online and the domain comes up as a blank "
        "placeholder page. Anyone searching for you right now is hitting a dead end."
    ),
    WebStatus.NONE: (
        "I was looking for a {trade} in {city} and found your listing, but I "
        "couldn't find a website for you anywhere."
    ),
    WebStatus.SOCIAL_ONLY: (
        "I found your Facebook page while looking for a {trade} in {city}, but "
        "no actual website. A lot of people won't call from a Facebook page alone."
    ),
    WebStatus.DIRECTORY: (
        "I found your listing while looking for a {trade} in {city}, but it looks "
        "like you don't have your own website - just the directory page."
    ),
    WebStatus.UNKNOWN: (
        "I was looking for a {trade} in {city} and came across {name}, but "
        "couldn't find a website for you."
    ),
}

_WHY_IT_MATTERS: dict[WebStatus, str] = {
    WebStatus.DEAD: (
        "A broken site is worse than no site. Someone searching for you finds an "
        "error page and assumes you've closed down."
    ),
    WebStatus.PARKED: (
        "A parked domain looks abandoned. People assume the business is gone."
    ),
    WebStatus.NONE: (
        "Most people check for a website before they call. No site means they call "
        "the competitor who has one."
    ),
    WebStatus.SOCIAL_ONLY: (
        "A Facebook page doesn't show up in Google searches the way a website does, "
        "and it doesn't let you show your services, hours and pricing properly."
    ),
    WebStatus.DIRECTORY: (
        "A directory listing sits next to your competitors and sends your customers "
        "to whoever pays the directory the most."
    ),
    WebStatus.UNKNOWN: (
        "If a customer can't find you online, they call whoever they can find."
    ),
}


def _greeting(lead: Lead) -> str:
    if lead.owner_name:
        return f"Hi {lead.owner_name.split()[0]}"
    return "Hi there"


def build_pitch(lead: Lead, config: Config, theme: Theme) -> str:
    trade = (lead.primary_category or "local business").lower()
    city = lead.city or "the area"
    opener = _OPENERS.get(lead.web_status, _OPENERS[WebStatus.UNKNOWN]).format(
        name=lead.name, trade=trade, city=city
    )
    why = _WHY_IT_MATTERS.get(lead.web_status, _WHY_IT_MATTERS[WebStatus.UNKNOWN])
    price = config.price
    greeting = _greeting(lead)
    agency = config.agency_name or "[your name]"
    your_phone = config.agency_phone or "[your phone]"

    evidence = f"**Why they're a lead:** {lead.web_status.label}"
    if lead.web_note:
        evidence += f" - {lead.web_note}"

    return f"""# Pitch: {lead.name}

| | |
|---|---|
| **Business** | {lead.name} |
| **Contact** | {lead.owner_name or "owner not identified"} |
| **Phone** | {lead.phone or "not listed"} |
| **Address** | {lead.address or "not listed"} |
| **Trade** | {lead.primary_category} |
| **Rating** | {f"{lead.rating}/5 from {lead.review_count} reviews" if lead.rating else "no rating data"} |
| **Lead score** | {lead.heat}/100 |

{evidence}

---

## The opening line

> {opener}

Then stop talking. Let them respond. This line works because it is *true and
specific* - you looked them up, and you are telling them something about their
own business they may not know.

---

## Phone script

**You:** {opener}

**Them:** *(some version of "no, we don't have one" / "I know, I've been meaning to")*

**You:** That's actually why I called. {why}

I build sites for {trade} businesses around {city}. I already put together a
full site for {lead.name} so you can see it rather than imagine it - five pages,
your services, your hours, your phone number, works properly on a phone.

Can I text you the link? Takes you thirty seconds to look at.

**→ Send the link. Do not pitch price yet.**

**Follow-up call (next day):**

**You:** Did you get a chance to look at it?

**Them:** *(yes / it looks good / how much)*

**You:** It's ${price} one time. That's the whole site, it's yours, no monthly
fee to me. If you want changes first, tell me what to change and I'll do it
before you pay anything.

---

## Text message version

> {greeting} - is this {lead.owner_name.split()[0] if lead.owner_name else "the owner"}
> of {lead.name}? {opener} I actually built you a site to show what it could look
> like - no charge to look: [LINK]. - {agency}, {your_phone}

---

## Email version

**Subject:** {lead.name} - your website

{greeting},

{opener}

{why}

I went ahead and built one for you so you can see it instead of imagining it -
five pages, your services, your hours, click-to-call for mobile:

**[LINK]**

If you like it, it's ${price} one time and it's yours - no monthly fees to me,
no contract. If you want anything changed, tell me and I'll change it before
you pay a cent.

If it's not for you, no hard feelings - keep the link either way.

{agency}
{your_phone}
{config.agency_email or ""}

---

## The four objections you will actually hear

**"How much?"** (asked before they've looked)
> ${price}, one time, and you own it. But look at it first - I'd rather you
> decide on the site than on the price.

**"I don't need a website, I get all my work from word of mouth."**
> That's the best kind of work. The thing is, word of mouth now means someone
> gets your name from a friend and then searches you. If nothing comes up, they
> hesitate. The site is there to catch the referrals you're already earning.

**"I had someone build one before and it was a nightmare / never finished."**
> Fair. That's why it's already built - you're not paying for a promise. It
> exists, you can look at it right now, and you pay when you're happy with it.

**"What's the monthly cost?"**
> Nothing to me. Hosting is free on the service I'd set you up on. You'd pay
> about $12-15 a year for the domain name directly to the registrar, and that
> is the only ongoing cost. I'm not reselling you anything.

---

## Before you call - check these

- [ ] Open the site and read it. Fix anything that reads wrong for this trade.
- [ ] Confirm the phone number on the site matches {lead.phone or "their real number"}.
- [ ] Confirm the address is right - a wrong address kills credibility instantly.
- [ ] Deploy it somewhere with a real link. A zip file attachment will not get opened.
- [ ] Best times to reach a {trade}: early morning (7-8am) or late afternoon (4-5pm).
  Avoid the middle of the day - they are on a job.

---

## What you are actually selling

Not "a website". You are selling the phone ringing more often. Keep the
conversation on their customers finding them, not on pages and design.

*Theme used: {theme.label}. Regenerate with a different trade category if the
look does not fit.*
"""


def build_handover(lead: Lead, config: Config, copy: SiteCopy, theme: Theme) -> str:
    agency = config.agency_name or "your web developer"
    contact = config.agency_phone or config.agency_email or ""

    # Built outside the f-string: it contains escaped quotes, and Python 3.11
    # rejects a backslash inside an f-string expression.
    if config.formspree_id:
        form_help = "The form is already wired to deliver to an inbox."
    else:
        form_help = (
            'Right now the form opens the visitor\'s email app. To have it send '
            'straight to your inbox instead: sign up free at formspree.io, create '
            'a form, and replace the `action="..."` value in `contact.html` with '
            'the address they give you. It takes about five minutes.'
        )

    rating_note = f" ({lead.rating}/5)" if lead.rating else ""
    domain_suggestion = lead.slug.replace("-", "")[:20]
    built_with = copy.generated_by.replace("llm:", "with AI assistance via ")
    support_line = (
        f"Questions: {contact}" if contact
        else "Contact your developer with any questions."
    )

    return f"""# {lead.name} - Website Handover

Everything here is yours. There is no monthly fee to {agency}, no contract, and
nothing locked to a platform.

## What you have

Five pages, all working on phones, tablets and desktop:

| File | Page |
|---|---|
| `index.html` | Home |
| `services.html` | Services |
| `about.html` | About |
| `reviews.html` | Reviews |
| `contact.html` | Contact |
| `site.css` | All the styling |
| `sitemap.xml`, `robots.txt` | Helps Google index the site |

Also built in:

- **Click-to-call** - on a phone, your number is a button that dials you
- **Google Maps** showing your location
- **Contact form**
- **Search markup** (schema.org LocalBusiness) so Google understands your
  business name, address, phone and hours - this is what helps you appear in
  local map results
- **Your rating** displayed{rating_note}

## Getting it online

**1. Get a domain name** (about $12-15/year)
   Namecheap, Cloudflare or Porkbun. Something short: `{domain_suggestion}.com`
   or similar. You buy this directly - it stays in your name.

**2. Put the site online** (free)
   Easiest option is Netlify Drop: go to **app.netlify.com/drop** and drag this
   whole folder onto the page. The site is live in about ten seconds. Then
   connect your domain in the site settings.

   Cloudflare Pages and GitHub Pages both work the same way and are also free.

**3. Add it to Google** (free, important)
   Search "Google Business Profile", claim your listing, and add your new
   website address to it. This is the single highest-impact thing you can do
   after the site is live.

## Making the contact form deliver to your inbox

{form_help}

## Editing the text yourself

Open any `.html` file in a plain text editor (Notepad, TextEdit) and change the
words between the tags. Save, and the change is live next time you upload.

The two things worth updating first:

1. **Your real hours** - in the footer of every page
2. **Real customer reviews** - `reviews.html` has instructions in a comment near
   the bottom showing exactly where to paste them.

## Please read: the reviews page

The reviews page ships with **no written testimonials on purpose**. Putting
invented customer quotes on your site is a legal risk to you, and customers
spot them. Add real ones as you collect them - the page has a template in the
comments showing where.

## Support

{support_line}

---
*Site built {built_with}. Theme: {theme.label}.*
"""
