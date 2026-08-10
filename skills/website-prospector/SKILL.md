---
name: website-prospector
description: Finds local businesses that have no website (or only a broken/social/parked one), verifies the gap with a live HTTP check, pulls their contact details, builds a complete ready-to-sell demo website for each, and writes the outreach pack to pitch it. Use when the user wants to find clients for web design, generate local business leads, find businesses without websites, build spec sites to sell, or run cold outreach for a web design service.
---

**IMPORTANT - Path Resolution:**
This skill can be installed in several locations. Determine the skill directory from where you loaded this SKILL.md, and substitute it for `$SKILL_DIR` below.

Common installation paths:

- Plugin system: `~/.claude/plugins/marketplaces/playwright-skill/skills/website-prospector`
- Manual global: `~/.claude/skills/website-prospector`
- Project-specific: `<project>/.claude/skills/website-prospector`

# Website Prospector

Turns "find me clients who need a website" into a folder of qualified leads,
finished demo sites, and the exact words to pitch them with.

The core idea: **build the site before the first contact.** A cold email saying
"I can build you a website" gets ignored. A cold email saying "I built you a
website, here it is" gets replies, because there is nothing to imagine.

## The pipeline

```
prospect  →  find businesses, verify the website gap, score and rank
build     →  generate a complete demo site for the best leads
outreach  →  write the email/SMS/voicemail/objection pack for each
```

## Quickstart

One command does all three:

```bash
cd $SKILL_DIR && node pipeline.js \
  --location "Boise, ID" \
  --niche plumber \
  --top 5 \
  --your-name "Sam Ruiz" \
  --your-phone "208-555-0100" \
  --out ./out
```

**Always show the user the output first**, before anything else:

```bash
open ./out/report.html      # macOS  (xdg-open on Linux, start on Windows)
```

## See the output shape without spending anything

`--source fixture` runs the whole pipeline against built-in sample businesses.
No network, no API key. Use it to show the user what they will get before
running a real search:

```bash
cd $SKILL_DIR && node pipeline.js --location "Boise, ID" --niche plumber --source fixture --top 3
```

## Choosing a source

| `--source` | Needs | Accuracy | When to use |
|---|---|---|---|
| `osm` *(default)* | nothing | good | The free default. OpenStreetMap + Overpass. Coverage varies by area — strong in cities, thin in rural US. |
| `places` | `GOOGLE_MAPS_API_KEY` | best | Google's own `websiteUri` is exactly what powers the Website button on a Maps listing. Costs money per request. |
| `maps` | Playwright | variable | Scrapes Google Maps in a browser. Slow and brittle; a fallback, not a default. Reuses the sibling `playwright-skill` Chromium. |
| `fixture` | nothing | n/a | Sample data for demos and tests. |

For `places`, set the key first:

```bash
export GOOGLE_MAPS_API_KEY="..."   # Places API (New) must be enabled
```

## Step by step

### 1. Find and qualify

```bash
node prospect.js --location "Austin, TX" --niche "roofing" --limit 40
```

| Option | Default | Notes |
|---|---|---|
| `--location` | required | "Boise, ID", "Leeds, UK", any geocodable place |
| `--niche` | required | free text: "plumber", "dog groomer", "mobile welding" |
| `--source` | `osm` | see table above |
| `--radius` | `15000` | metres, for `osm`/`places` |
| `--limit` | `40` | max qualified leads kept |
| `--include-weak` | off | also keep businesses whose site is live but bad (no HTTPS, not mobile-ready) — a rebuild pitch rather than a first-site pitch |
| `--concurrency` | `8` | parallel website checks |
| `--out` | `./out` | output directory |

Writes `out/leads.json`, `out/leads.csv`, `out/report.html`.

### 2. Build the demo sites

```bash
node build.js --top 5              # best 5 leads
node build.js --id osm-node-12345  # one specific lead
node build.js --all                # every qualified lead
```

Each site lands in `out/sites/<slug>/index.html` with a `README.md` listing the
placeholders still to fill in.

### 3. Write the pitches

```bash
node outreach.js --top 5 \
  --your-name "Sam Ruiz" --your-phone "208-555-0100" --your-email "sam@example.com" \
  --price 500 --demo-url "https://redline-plumbing.netlify.app"
```

Each pack lands in `out/outreach/<slug>.md`: two cold emails, an SMS, a
voicemail script, a walk-in opener, two follow-ups, objection handling, and a
pre-send checklist.

Pass `--demo-url` once the demo is actually hosted, so the pitch links to a live
page instead of a local file path.

## What "no website" actually means here

A directory saying a business has no website is a *claim*. Every lead therefore
gets a real HTTP request before it is treated as qualified:

| Status | Meaning | Qualified? |
|---|---|---|
| `none` | no URL on the listing at all | yes |
| `broken` | DNS failure, refused, or 4xx/5xx | yes |
| `parked` | resolves to a placeholder / for-sale page | yes |
| `social_only` | the "website" is Facebook/Instagram/Linktree | yes |
| `directory` | only a Yelp/YellowPages/`business.site` listing | yes |
| `live_weak` | real site, but no HTTPS / not mobile-ready / no content | only with `--include-weak` |
| `live` | healthy modern site | no |

## How leads are scored (0-100)

- **Size of the gap** (up to 40) — no site at all outranks social-only
- **Reachability** (up to 27) — phone, email, social handle
- **Evidence of a real business** (up to 26) — review count and rating
- **Job value** (10) — roofing/HVAC/legal/dental pay back $500 on one job
- **Complete address** (7) — a storefront and a local-SEO angle

Tier A ≥ 70 (call first), B ≥ 50, C below.

## What the generated site is

One self-contained `index.html`. No build step, no CDN, no external fonts or
images — so it can be hosted anywhere and cannot break because a third party
went away. Each site includes:

- Responsive layout, sticky header, click-to-call on every screen
- Industry-specific services, colour palette, and trust points (20 industries)
- Real hours/address/phone from the source data
- A quote form that emails the owner
- `LocalBusiness` JSON-LD so it indexes properly in local search
- Accessible markup: skip link, landmarks, focus states, reduced-motion support

**Host it:** drag the folder onto Netlify Drop, push to GitHub Pages, or upload
the single file to any shared host.

## Honesty rules (these are load-bearing)

The generator will not invent testimonials, awards, years in business, or
credentials. Ratings and review counts render **only** when they came from real
source data. Anything the owner must supply is emitted as a
`[[REPLACE: ...]]` marker, highlighted in yellow on the page so it cannot ship
unnoticed, and listed as a checklist in each site's `README.md`.

Service descriptions are generic category copy. They describe what a plumber
does, not what *this* plumber does — check them before sending.

## Before the user contacts anyone

Tell them to:

1. **Confirm the gap themselves** — search the business name. Directory data
   goes stale, and opening with "you don't have a website" when they do ends the
   conversation instantly.
2. **Check the number against local do-not-call rules** before calling or
   texting. In the US that means the National DNC Registry and state lists;
   business-to-business rules differ from consumer rules, and SMS has its own
   consent requirements.
3. **Follow cold-email law** for their jurisdiction — CAN-SPAM (US) requires a
   real physical address and a working opt-out; CASL (Canada) and GDPR/PECR
   (UK/EU) are consent-based and stricter.
4. **Fill in every `[[REPLACE]]` marker** before showing a site to its owner.

The generated SMS template already carries an opt-out line. Leave it there.

## Running the tests

```bash
cd $SKILL_DIR && node test.js
```

45 offline tests covering website classification, scoring, dedupe, hours
parsing, HTML escaping, and both generators. No network required.

## Troubleshooting

**"Could not geocode location"** — be more specific: `"Springfield, IL"` rather
than `"Springfield"`. Add the country for non-US places.

**Overpass returns nothing** — OSM coverage is thin in some areas. Widen
`--radius`, try a broader `--niche`, or switch to `--source places`.

**Everything comes back `broken`** — the machine has no outbound internet, or a
proxy is blocking it. Verify with `curl -I https://example.com`.

**`GOOGLE_MAPS_API_KEY is not set`** — export the key, or use `--source osm`.

**Playwright missing (for `--source maps`)** — `cd ../playwright-skill && npm run setup`.

## Scaling it up

- Run several niches into separate folders, then work the tier-A leads first.
- `leads.csv` imports directly into any CRM or spreadsheet.
- Host the top demos on free static hosting and use real URLs in `--demo-url` —
  a live link converts far better than an attachment.
- Re-run monthly. Businesses that ignored the first pitch often say yes later,
  and the demo is already built.
