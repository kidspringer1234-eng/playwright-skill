# Website Prospector

Finds local businesses with no website, verifies the gap is real, builds a
complete demo site for each, and writes the pitch to sell it.

Built to support one specific sales motion: **build the site before the first
contact.** "I can build you a website" is ignored. "I built you a website, here
it is" gets replies.

## Install

Nothing to install for the default path — Node 18+ only. The `maps` source
additionally uses the sibling `playwright-skill`.

## Try it with no network and no API key

```bash
node pipeline.js --location "Boise, ID" --niche plumber --source fixture --top 3
open ./out/report.html
```

## Real run

```bash
node pipeline.js \
  --location "Boise, ID" \
  --niche plumber \
  --top 5 \
  --your-name "Sam Ruiz" \
  --your-phone "208-555-0100"
```

Produces:

```
out/
  report.html              lead dashboard - open this first
  leads.json               full records
  leads.csv                CRM/spreadsheet import
  sites/<slug>/index.html  self-contained demo website
  sites/<slug>/README.md   placeholders to fill + hosting notes
  outreach/<slug>.md       emails, SMS, voicemail, objections
```

## Sources

| `--source` | Needs | Notes |
|---|---|---|
| `osm` *(default)* | nothing | OpenStreetMap via Overpass. Free. Coverage varies by area. |
| `places` | `GOOGLE_MAPS_API_KEY` | Google Places API (New). Most accurate, costs per request. |
| `maps` | Playwright | Scrapes Google Maps. Slow and brittle — a fallback. |
| `fixture` | nothing | Sample data for demos and tests. |

## Verification

Every lead gets a live HTTP check before it counts, because a directory saying
"no website" is a claim, not a fact:

`none` · `broken` · `parked` · `social_only` · `directory` → qualified
`live_weak` → qualified only with `--include-weak`
`live` → dropped

## What it will not do

No invented testimonials, awards, years in business, or credentials. Ratings
appear only when they came from real source data. Everything the owner must
supply is a `[[REPLACE: ...]]` marker, highlighted on the page and listed in the
site's README.

## Before you contact anyone

Confirm the gap yourself, check numbers against local do-not-call rules, and
follow the cold-outreach law where you are (CAN-SPAM, CASL, GDPR/PECR). The
generated SMS carries an opt-out line — leave it there.

## Tests

```bash
node test.js     # 45 offline tests, no network
```

## Full documentation

See [SKILL.md](SKILL.md).
