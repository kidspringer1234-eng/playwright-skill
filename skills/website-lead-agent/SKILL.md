---
name: website-lead-agent
description: Finds local businesses that have no website, verifies the gap with a live web search, generates a complete ready-to-sell website for each one, and drafts the outreach (email, SMS, call script, proposal). Use when the user wants to find web design clients, prospect local businesses, build spec sites to sell, or run cold outreach for web services.
---

**IMPORTANT - Path Resolution:**
This skill can be installed in different locations. Determine the skill directory from where you loaded this SKILL.md and use it in place of `$SKILL_DIR` below.

Common installation paths:

- Plugin system: `~/.claude/plugins/marketplaces/playwright-skill/skills/website-lead-agent`
- Manual global: `~/.claude/skills/website-lead-agent`
- Project-specific: `<project>/.claude/skills/website-lead-agent`

# Website Lead Agent

Turns "find me clients who need a website" into a worked pipeline: a ranked list
of local businesses with no site, their phone numbers, a finished website for
each one, and the words to sell it.

The pitch is **"here is the site, already built"** rather than "would you like a
website" — that is the whole point of building before contacting.

## Pipeline

```
find  ->  verify  ->  build  ->  pitch  ->  shots
```

| Stage    | What it does                                                            | Network |
| -------- | ----------------------------------------------------------------------- | ------- |
| `find`   | Queries OpenStreetMap for businesses with no `website` tag, ranks them   | Yes     |
| `verify` | Live web search per lead to confirm they really have no site            | Yes     |
| `build`  | Generates a complete self-contained website per lead                     | No      |
| `pitch`  | Writes email, follow-up, SMS, call script and a printable proposal       | No      |
| `shots`  | Screenshots each site (desktop + phone) via Playwright                   | No      |

Each stage reads and writes the same `leads.json`, so any stage can be re-run on
its own without repeating the stage before it.

## Setup (first time)

```bash
cd $SKILL_DIR && npm run setup
```

Installs Playwright and Chromium. Only `shots` needs the browser — the rest of
the pipeline runs without it.

## Try it with no network

```bash
cd $SKILL_DIR && node bin/agent.js demo --out /tmp/lead-demo
```

Runs the whole pipeline against bundled sample data (invented businesses, 555
numbers). Open `/tmp/lead-demo/index.html` to see the dashboard. **Use this
first** when showing the user how the tool works — it costs nothing and touches
no real business.

## Real run

```bash
cd $SKILL_DIR && node bin/agent.js run \
  --location "Springfield, IL" \
  --radius 8000 \
  --category trades,auto,dental \
  --top 8 \
  --seller-name "Jane Doe" \
  --seller-business "Doe Web Studio" \
  --seller-phone "(217) 555-0300" \
  --seller-email jane@doeweb.example \
  --seller-address "12 Oak St, Springfield, IL 62704" \
  --out ~/leads/springfield
```

Ask the user for their name, business name, phone, email and postal address
before running `pitch` — the drafts are unusable without them, and the postal
address is what makes the email drafts CAN-SPAM compliant.

## Output layout

```
<out>/
  index.html                  Dashboard — work the list from here
  leads.json                  Full pipeline state
  leads.csv                   For a CRM or spreadsheet
  sites/<business-slug>/
    index.html                The website (one self-contained file)
    PROPOSAL.html             One-page printable proposal
    OUTREACH.txt              Email, follow-up, SMS, call script, objections
    preview-desktop.png       Screenshots
    preview-mobile.png
```

## Individual stages

```bash
# 1. Find candidates
node bin/agent.js find --location "Boise, ID" --radius 5000 --with-phone --out ./leads

# 2. Confirm they really have no website (live searches, paced — takes a minute)
node bin/agent.js verify --out ./leads --limit 25

# 3. Build sites for the best ones
node bin/agent.js build --out ./leads --top 10 --agency "Doe Web Studio"

# 4. Write the outreach
node bin/agent.js pitch --out ./leads --seller-name "Jane Doe" --price 500

# 5. Screenshot them
node bin/agent.js shots --out ./leads

# Rebuild a single lead after editing its record
node bin/agent.js build --out ./leads --only marisol-s-hair-studio
```

Run `node bin/agent.js help` for the full option list.

## Categories

`--category` accepts any of: `trades`, `salon`, `restaurant`, `cafe`,
`landscaping`, `auto`, `cleaning`, `dental`, `medical`, `wellness`, `fitness`,
`pet`, `childcare`, `professional`, `lodging`, `retail`, `general`.

Highest-value first: `trades`, `dental`, `medical`, `childcare`, `professional`,
`auto` and `landscaping` are scored up, because one job is worth far more than
$500 to them and the ROI argument closes itself.

## How leads are scored

Ranked 0–100. Reachability dominates — a business you cannot phone is not a
lead. Contributing factors:

- Phone number on file (biggest single factor)
- Business type's customer value
- Complete street address (local SEO argument)
- Opening hours present and OSM record recently edited (the business is alive)
- Active on social but no website (already sold on being online — easiest close)
- Distance from your search centre (these are deals you close in person)
- Penalty for records untouched in 6+ years

`verify` adjusts the score afterwards and drops anything that turns out to have
a site.

## Things to tell the user

- **OpenStreetMap data goes stale.** Confirm the business is still open before
  calling. `verify` catches businesses that already have a site; it cannot tell
  you the shop closed last year.
- **Generated sites are drafts.** The facts come from the OSM record; everything
  else is generic category copy. Read each one for claims that may not be true
  of that business before showing an owner.
- **No fake reviews.** The generator deliberately omits testimonials and leaves a
  comment explaining where real ones go. Do not add invented ones.
- **Photos are placeholders.** Every image slot is a styled panel marked
  "Photo goes here" — real photos come from the owner.
- **Cold outreach is regulated.** See `COMPLIANCE.md` in this directory before
  sending anything, particularly for SMS.

## Working with the results

The dashboard (`<out>/index.html`) is the working surface: score, phone number,
verification status and links to each generated site and pitch. When the user
asks "who should I call first", read `leads.json` and answer from `score` and
`scoreReasons` rather than re-running the pipeline.

To host previews so the owner can open a real link rather than a file path, put
the `sites/` directory on any static host and re-run `pitch` with
`--preview-base https://previews.yourdomain.com`.
