---
name: website-prospector
description: Find local businesses that have no website, verify it, build each one a complete site, and generate the outreach to sell it. Use when the user wants to find clients or leads for web design, prospect local businesses, find businesses without websites, build spec/preview sites to sell, or run cold outreach for a web design service.
---

**IMPORTANT — Path Resolution:**
This skill can be installed in different locations (plugin system, manual, global, or project-specific). Determine the skill directory from where you loaded this SKILL.md and substitute it for `$SKILL_DIR` in every command below.

Common installation paths:

- Plugin system: `~/.claude/plugins/marketplaces/playwright-skill/skills/website-prospector`
- Manual global: `~/.claude/skills/website-prospector`
- Project-specific: `<project>/.claude/skills/website-prospector`

# Website Prospector

Finds local businesses with no website, confirms it with a real browser, builds each of them a finished website, and writes the email, call script and proposal to sell it.

## Setup (first time only)

```bash
cd $SKILL_DIR && npm run setup
```

Then collect the user's own details once — they go into every pitch, and a
US commercial email legally needs a real mailing address:

```bash
export AGENCY_NAME="Their business name"
export AGENCY_PERSON="Their name"
export AGENCY_PHONE="Their phone"
export AGENCY_EMAIL="Their email"
export AGENCY_ADDRESS="Their mailing address"
export PROSPECTOR_CONTACT="their@email.com"   # identifies you to OSM's free APIs
```

If the user has not given these, run anyway — the copy emits `[YOUR NAME]`
style placeholders rather than silently shipping blanks.

## What to ask before running

You need two things and only two things:

1. **Where** — a city, town, postcode or neighbourhood ("Tulsa, OK", "SE15 London")
2. **What kind of business** — or default to the `best_bets` preset (trades and
   practices that can comfortably justify $500)

Ask for the location if it is missing. Do not ask for anything else; the
defaults are good.

## The pipeline

Run the whole thing:

```bash
cd $SKILL_DIR && node bin/prospect.js run --location "Tulsa, OK" --category best_bets --top 5
```

Or step by step, which is better when the user wants to review between stages:

```bash
# 1. FIND — query OpenStreetMap for businesses with no website tag
node bin/prospect.js find --location "Tulsa, OK" --category home_services --radius 15

# 2. VERIFY — open a real browser, guess likely domains, search the open web.
#    A missing OSM tag does NOT mean no website. Never skip this step.
node bin/prospect.js verify --top 25

# 3. BUILD — generate a complete site per prospect, with screenshots
node bin/prospect.js build --top 5 --shots

# 4. OUTREACH — email, follow-up, call script, SMS and a $500 proposal
node bin/prospect.js outreach --top 5 --preview-base "https://preview.example.com"
```

Everything lands in `./out/` (override with `--out`):

```
out/
  prospects.json          full records, scored and sorted
  prospects.csv           same, for a spreadsheet or CRM import
  sites/<slug>/index.html the finished website (one self-contained file)
  sites/<slug>/*.png      desktop + mobile screenshots for the pitch
  outreach/<slug>.txt     email, follow-up, call script, SMS, proposal
```

List what verticals are available:

```bash
node bin/prospect.js categories
```

## Rules you must follow

**Verify before you pitch.** OpenStreetMap missing a `website` tag means
nobody added one, not that none exists. Pitching "you don't have a website" to
someone who does destroys the lead and the user's reputation. Always run
`verify` before `build`, and only build for prospects where
`verification.hasWebsite === false`.

**Never invent facts about a business.** The copy generator deliberately makes
no claims it cannot support — no fake review counts, no "serving you since
1985", no invented awards, no licence numbers. Anything the owner must confirm
is emitted as `[CONFIRM]`. If you hand-edit the copy, hold that line. A site
full of invented claims is a legal problem for the buyer, not just a tacky one.

**Keep the preview banner until it is sold.** Generated sites carry a banner
saying they are an unofficial preview and not affiliated with the business.
Only pass `--production` once the client has actually bought it. Do not put a
business's name on a live public URL that claims to be their official site
before they have agreed.

**Outreach is the user's to send, never yours.** Generate the drafts. Do not
send email, submit contact forms, or place calls on the user's behalf unless
they explicitly ask, and even then only through a channel they have set up.

**Point out the rules once, then let the user decide.** Cold B2B email is
generally lawful in the US (CAN-SPAM: identify yourself, give a physical
address, honour opt-outs — the templates do all three) and in the UK/EU for
business addresses, but automated marketing SMS and calls to numbers on a
do-not-call list are a different matter (TCPA and equivalents). The SMS
template is marked manual-send-only for that reason. Mention this once when
first generating outreach; do not repeat it every run.

**Respect the data sources.** OpenStreetMap data is ODbL-licensed and free to
use with attribution (generated sites credit it in the footer). Nominatim
allows one request per second and requires a real User-Agent — both are
enforced in code. Do not swap in a Google Maps or Yelp scraper; that violates
their terms.

## Improving a specific site before pitching

The generated site is a strong starting point, not a ceiling. When the user
wants a specific prospect's site to be better, edit
`out/sites/<slug>/index.html` directly — it is one readable file with inlined
CSS. High-value edits, in order:

1. **Real photos.** The single biggest gap. Ask the user for photos, or leave a
   note in the pitch that photos come from the owner on day one.
2. **Real services.** Replace any `[CONFIRM]` markers with what the business
   actually does, if you can establish it from their Facebook page.
3. **Real reviews.** If the business has public reviews, quote them accurately
   with attribution. Never write fictional testimonials.

Re-screenshot after editing:

```bash
cd $SKILL_DIR && node -e "
require('./lib/verify').screenshotSite('file://\$PWD/out/sites/<slug>/index.html', 'out/sites/<slug>', '<slug>')
  .then(s => console.log(s))"
```

## Hosting the previews

The site is a single HTML file with no build step, so anything works. Cheapest
credible options to suggest:

- **Cloudflare Pages / Netlify drop** — free, instant, gives a public URL to
  put in the pitch email
- **A subdomain of the user's own domain** — `preview.theirstudio.com/<slug>/`
  looks more professional in an email than a random subdomain
- After the sale, move it to the client's own domain and re-run `build` with
  `--production` to strip the preview banner

## Economics to be honest about

At $500 per site, the constraint is reply rate, not build time — the tool
builds a site in under a second. Typical cold outreach converts in the low
single digits, so tell the user plainly: expect to contact on the order of
50-100 verified businesses per sale when starting out, and that the phone
script converts far better than email alone. Suggest starting with 20-30
prospects in one vertical, since the second site in a vertical is much faster
to pitch than the first.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `All Overpass mirrors failed` | Corporate/VPN network blocking it. Set `OVERPASS_URLS` to a reachable mirror, or run from a different network. |
| `Could not find a place called ...` | Make the location more specific: add state or country. |
| Very few prospects found | Widen `--radius`, or use a broader preset. Rural areas have thinner OSM coverage. |
| Screenshots fail with "Executable doesn't exist" | Playwright version does not match the installed browser. Set `PLAYWRIGHT_CHROMIUM_PATH` to the chromium binary, or run `npx playwright install chromium`. |
| Verify says a business has a site but it does not | Check `verification.evidence` in `prospects.json` — a shared-name business elsewhere can trigger a false positive. Override by hand. |
