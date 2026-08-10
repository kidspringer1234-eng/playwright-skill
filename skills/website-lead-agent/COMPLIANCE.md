# Compliance notes

Prospecting local businesses for web design work is ordinary commercial
activity. A few rules still apply, and this tool is built to keep you on the
right side of them by default. This is a practical summary, not legal advice —
rules vary by country and state, so check what applies where you and the
recipient are.

## Data sources

**OpenStreetMap** (ODbL 1.0). The lead data — names, phone numbers, addresses,
opening hours — is published business contact information from OSM. Attribution
is required if you republish the data itself; the generated websites credit
nothing because the facts on them (a business's own phone number and address)
are not a substantive extract of the database. The dashboard carries the source
line. Do not resell the lead list as a database product without reading the ODbL.

**Rate limits.** Nominatim and Overpass are free volunteer-run services with
published usage policies. The client sends a descriptive User-Agent, throttles
to roughly one request per second against geocoding, spaces Overpass queries,
retries with exponential backoff and fails over between mirrors. Do not remove
that throttling to run bigger sweeps — you will get the endpoints blocked for
everyone. For volume, run your own Overpass instance or use a commercial data
provider.

**Verification searches** go to a public search endpoint at roughly one query
every three seconds. Same principle.

## Email (US: CAN-SPAM)

Commercial email to a business address is legal in the US. What is required:

- **Accurate headers and subject lines.** No spoofed From, no misleading subject.
- **A valid physical postal address** in the message. This is why `pitch` refuses
  to look right without `--seller-address` — the address line is in the template.
- **A working opt-out**, honoured within 10 business days. The drafts say
  `Reply "no thanks" and I will not contact you again`. That only counts if you
  actually do it. Keep a suppression list.
- **Identify it as an ad** if the recipient has not asked for it. The drafts open
  by saying plainly what they are.

Outside the US the bar is higher. Canada's **CASL** generally requires consent
before commercial email, with a limited exemption for messages sent to a
published business address that relate to that business's role — read it before
emailing Canadian prospects. The EU/UK under **GDPR/PECR** allow B2B email
marketing on a legitimate-interest basis in many cases, but you must identify
yourself, offer opt-out, and honour it.

## SMS (US: TCPA)

Cold commercial texting is a materially different risk from email. The TCPA
carries statutory damages per message, and several states have their own
versions. The SMS draft in every outreach pack is marked accordingly and is
intended for prospects who have given you their mobile number for this purpose,
not for cold lists. **When in doubt, call or email instead.**

## Calling

Check national and state do-not-call rules. In the US, business-to-business
calls are largely outside the DNC registry's scope, but state rules vary and
some require you to identify yourself and the purpose of the call immediately —
which the provided script does anyway. Call during normal business hours.

## The websites you generate

- **Do not publish anything under a business's name without the owner's
  agreement.** A preview link you send to the owner is fine; putting their name
  live on a public domain before they have said yes is not.
- **Do not register a domain in their business name** before they agree to buy.
  It reads as a hostage tactic, and in some jurisdictions registering a domain
  matching someone's mark in bad faith is actionable.
- **Review the copy.** Category templates say things like "ask about our
  licensing and coverage" precisely so the page never asserts that a specific
  business is licensed, insured, or warrants its work. If you edit copy back into
  a claim, you are the one making it.
- **No invented reviews or testimonials.** The generator omits them on purpose.
  Fabricated reviews are illegal in the US under the FTC's rule on consumer
  reviews and testimonials, and they are the fastest way to destroy the trust
  you are trying to build.
- **No impersonation.** The site is a proposal you made, not something published
  by the business. Say so.

## Selling

Be straight about what $500 buys: a static site, the files, and the handover.
Say plainly what is not included — hosting fees, the domain registration fee,
ongoing changes, photography. The generated proposal has a "what is not
included" column for exactly this reason. Deliver what you said, hand over the
files, and let them take it elsewhere if they ever want to.
