# Prospector

Finds local businesses that have no working website, pulls their contact
details, and builds each one a complete 5-page site you can sell.

Run it, type `plumbers` + `Tulsa, OK`, and you get a ranked list of businesses
with no web presence, their phone numbers, a finished website for each, and a
pitch script keyed to why each one is a lead.

```bash
pip install -r requirements.txt
python run.py                       # dashboard at http://127.0.0.1:8420
```

No API keys required. It works out of the box on free sources.

---

## What makes the lead list actually useful

Most tools treat "has a website" as a yes/no field from a directory. That
throws away the best leads and keeps bad ones. Prospector checks every result
itself and sorts them into five kinds of prospect:

| Status | What it means | Why it matters |
|---|---|---|
| **Website down** | A site is listed but it does not load | **Best lead.** "I noticed your website is down" is a conversation, not a cold call |
| **Domain parked** | Registered, but shows a placeholder or for-sale page | Looks abandoned to customers. Very strong opener |
| **No website** | Nothing found in any listing, and no site found by domain search | The classic prospect |
| **Social only** | A Facebook page, no real site | Warm: they already believe in being findable |
| **Directory only** | Just a Yelp/YP page | Warm: they are paying a directory to send them customers |

Businesses with a **working** site are filtered out automatically.

Two accuracy details that matter more than they sound:

- **A missing website field is not proof.** Before declaring "no website",
  Prospector searches for likely domains. A hit only counts if the page proves
  it belongs to that business (its phone number or name + city appears on it).
  Without that check you would pitch people who already have a site.
- **A listed URL is not proof either.** Every URL is actually fetched. Dead
  domains, expired SSL, parked pages and Facebook redirects are all detected
  and become *better* leads, not discarded ones.

---

## What gets built

Five pages per business, in `out/<business-slug>/`:

```
index.html  services.html  about.html  reviews.html  contact.html
site.css  robots.txt  sitemap.xml
PITCH.md      <- your call script, SMS and email
HANDOVER.md   <- what you give the client after they pay
```

Every site is self-contained: no build step, no CDN, no dependencies. Drag the
folder onto Netlify Drop and it is live in ten seconds.

Included: click-to-call (a sticky call button on mobile, where most local
traffic is), Google Maps embed, contact form, schema.org `LocalBusiness`
markup for map results, per-trade theming, and a real favicon.

**Nine trade themes.** A plumber and a day spa get genuinely different sites —
different palette, typography, hero treatment, service list, and *voice*. The
plumber page offers a free estimate; the salon page offers an appointment. That
difference is what stops the site reading as a template.

---

## Two things it deliberately will not do

**It does not invent testimonials.** It would look better and it is a
fabricated endorsement published under a real business's name, at a real
address. Owners spot it, and it exposes them to a false-advertising complaint.
The reviews page shows their real aggregate rating where one exists, and
otherwise a clearly-marked empty state with instructions for adding real ones.

**It does not invent email addresses.** For these businesses the owner's email
is usually not published, and guessing `info@theirdomain.com` is useless when
the whole point is that they have no domain. Anything inferred is flagged
`unverified guess` in the dashboard and never printed on the client's own site.
Phone is the real channel for this market, and phone data is good.

Related: if there is no verified delivery address and no form endpoint
configured, the contact page renders a phone-first section instead of a form.
A form posting to an unverified address swallows customer enquiries silently,
which is the worst thing a small business site can do.

---

## Sources

| Source | Key needed | Notes |
|---|---|---|
| **Yellow Pages** | No | Scraper. Good coverage, workable. Respect the delay |
| **OpenStreetMap** | No | Free forever. Thinner on small businesses |
| **Google Places** | `GOOGLE_PLACES_API_KEY` | Best by a wide margin. ~$32/1000 searches; free monthly credit covers a few thousand |
| **Yelp** | `YELP_API_KEY` (free) | Uses the Fusion API, 500 calls/day |

Sources run together and results are merged — a business found twice becomes
one lead with the better data from each, matched on phone number so
"Mike's Plumbing" and "Mikes Plumbing LLC" do not both appear.

**On Yelp:** its site is heavily bot-protected, so scraping it returns
challenge pages within a few dozen requests. The free Fusion API is used
instead. Fusion does not expose the business's website — that is fine here,
because the website check is done independently anyway.

**On scraping politeness:** the default 2–4.5s randomised delay is not
decoration. Drop it to zero and Yellow Pages stops serving you within the hour,
at which point the source is worth nothing. If you start seeing blocks, raise
it.

---

## Using it

### Dashboard

```bash
python run.py                 # http://127.0.0.1:8420
python run.py --port 9000
```

Search → leads table sorted by lead score → open a lead → **Build site** →
preview it inline → copy the pitch → mark them contacted/sold. Export CSV any
time.

### Terminal

```bash
python run.py find "plumbers" "Tulsa, OK"              # search
python run.py find "hair salon" "Austin, TX" --build 5 # search + build top 5 sites
python run.py build all                                # build sites for every stored lead
python run.py doctor                                   # what is configured, what is not
```

---

## Configuration

Everything is environment variables. `cp .env.example .env` and fill in what
you have — all of it is optional.

Worth setting early:

```bash
PROSPECTOR_AGENCY_NAME="Your Name"     # appears in the pitch scripts
PROSPECTOR_AGENCY_PHONE="555-123-4567"
PROSPECTOR_PRICE=500
PROSPECTOR_FORMSPREE_ID=xyzabc         # free at formspree.io - makes the contact forms live
```

### Better website copy (optional)

Built-in copy is per-trade, deterministic, free and offline — good enough to
sell. An LLM writes sharper prose for a fraction of a cent per site:

```bash
ANTHROPIC_API_KEY=sk-ant-...
# ...or any OpenAI-compatible endpoint, including a local gateway:
OPENAI_BASE_URL=http://localhost:20128/v1
```

The LLM prompt forbids inventing testimonials, awards, certifications, staff
counts or founding dates, and generation falls back to templates on any
failure, so a bad response can never produce a broken or dishonest site.

---

## Selling the thing

`PITCH.md` in each site folder has the call script, SMS, email and objection
handling, with the opener matched to why that business is a lead. The core
sequence:

1. **Build the site first.** You are not selling a promise, you are showing a
   finished thing. That is the entire advantage.
2. **Deploy it to a real link.** Netlify Drop, free, ten seconds. A zip
   attachment does not get opened.
3. **Lead with the observation, not the offer** — "your website isn't loading"
   or "I couldn't find a website for you". Then stop talking.
4. **Send the link before quoting a price.** Let them react to the site.
5. **Quote $500 once, one time, they own it, no monthly fee to you.** Hosting
   is genuinely free; the only ongoing cost is ~$12/year for the domain, paid
   by them directly to a registrar.

Best times to reach a trade business: 7–8am or 4–5pm. Midday they are on a job.

---

## Tests

```bash
python3 tests/test_prospector.py            # 26 tests
python3 tests/test_pipeline_integration.py  # 3 end-to-end, network stubbed
```

The network is stubbed deliberately — a suite that depends on Yellow Pages
being reachable fails for reasons unrelated to this code, and a red suite
nobody trusts is worse than none.

Several tests exist because they caught real bugs during the build: Jinja
autoescaping silently corrupting the JSON-LD (page looked perfect, structured
data was unparseable), a guessed email leaking into the contact form's
`mailto:` target, and home-services copy being applied to a hair salon.

---

## Layout

```
prospector/
  config.py      env-driven configuration
  models.py      Lead + WebStatus (the five-way prospect classification)
  storage.py     SQLite; re-running a search never clobbers your notes
  webcheck.py    website verification - the accuracy core
  pipeline.py    sources -> dedupe -> verify -> store
  enrich.py      owner-name extraction, phone normalisation
  sources/       yellowpages, google_places, openstreetmap, yelp
  sitegen/       themes, copy, builder, pitch + HTML templates
  dashboard/     FastAPI app + templates
```

Adding a fifth source means writing one `LeadSource` subclass with a `fetch()`
method and registering it in `sources/__init__.py`.

---

## Legal note, briefly

Scraping directory sites is against Yellow Pages' and Yelp's terms of service.
Business names, addresses and phone numbers are public facts and generally not
copyrightable, but the terms are a contract question independent of that. The
API-based sources (Google Places, Yelp Fusion) carry no such issue and are the
recommended path. Cold outreach is separately regulated — US commercial email
falls under CAN-SPAM, and cold SMS to mobile numbers is riskier still under the
TCPA. Phone calls to a business line are the safest channel, which happens to
also be the one that works best here.
