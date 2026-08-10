---
name: client-prospector
description: Find local businesses that have no website, verify it, build each one a complete single-page site, and generate the outreach, contract and invoice to sell it. Also runs an AI voice agent that phones prospects who asked for a callback, or answers the phone as a receptionist for a paying client. Use when the user wants to find web design clients, prospect for local businesses without websites, build demo sites to pitch, run a website-selling side business, or give an agent a phone voice.
---

**IMPORTANT - Path Resolution:**
This skill can be installed in different locations (plugin system, manual, global, or project-specific). Determine the skill directory from where you loaded this SKILL.md, and substitute it for `$SKILL_DIR` below.

Common installation paths:

- Plugin system: `~/.claude/plugins/marketplaces/playwright-skill/skills/client-prospector`
- Manual global: `~/.claude/skills/client-prospector`
- Project-specific: `<project>/.claude/skills/client-prospector`

# Local Client Prospector

Finds businesses with no website, builds each a site worth paying for, and hands
over everything needed to sell it.

## Setup (first time only)

```bash
cd $SKILL_DIR && npm install
```

Playwright is only needed for verification and preview screenshots. Everything
else runs on Node alone.

Then capture the user's own details once, so their name and price appear in
every email, contract and invoice:

```bash
cp $SKILL_DIR/seller.example.json ./seller.json   # then edit it
```

If the user has not given you their name, phone, email and price, **ask before
generating outreach** - otherwise every document ships with `[Your name]` in it.

## The one-command run

```bash
cd $SKILL_DIR && node scripts/pipeline.mjs \
  --place "Springfield, Illinois" --niche plumber,electrician,roofing \
  --top 5 --demo --out <absolute-path-to-user-workspace>/out --seller ./seller.json
```

Writes `out/prospects.csv` plus one folder per prospect containing
`index.html`, `preview-mobile.png`, `outreach.md`, `agreement.md` and `invoice.md`.

**Always pass `--out` pointing into the user's working directory**, never the
skill directory.

## Running the stages separately

Prefer this when the user wants to review results between steps.

```bash
# 1. Find - businesses with no website tag, scored by how sellable they are
node scripts/find-prospects.mjs --place "Springfield, Illinois" \
  --niche plumber --radius 15000 --limit 50 --require-phone --out ./out

# 2. Verify - search the web to drop anyone who actually has a site (Playwright)
node scripts/verify-prospects.mjs --in ./out/prospects.json --limit 25

# 3. Build - a complete single-file website for one prospect
node scripts/generate-site.mjs --in ./out/prospects.json --index 0 --demo --reviews

# 4. Preview images for the pitch
node scripts/screenshot-site.mjs --all --dir ./out/sites

# 5. Sales pack - emails, call scripts, agreement, invoice
node scripts/outreach.mjs --in ./out/prospects.json --all --top 5
```

For a business the user found themselves, skip straight to a site:

```bash
node scripts/generate-site.mjs --business "Joe's Plumbing" --niche plumber \
  --phone "(555) 010-1234" --city Springfield --state IL --address "12 Main St" --demo
```

Every script accepts `--help`. Niches live in `lib/niches.mjs`; run
`node scripts/find-prospects.mjs --help` for the current list.

## What the generated site contains

One `index.html` per business: no build step, no dependencies, no external
requests. Hero, services, about, opening hours with a live open/closed badge,
contact section, contact form, sticky mobile call bar, `LocalBusiness` JSON-LD,
light and dark themes, and a colour palette chosen from the business's trade.

## Rules that matter

1. **Verify before pitching.** OpenStreetMap listings go stale. Step 2 exists
   because pitching "you have no website" to someone who has one loses the sale
   in one sentence. Only skip it if the user insists.
2. **Never invent reviews, ratings, years in business or job counts.** The
   generator leaves these as visible `data-todo` placeholders on purpose. Fill
   them from what the owner tells you, or delete the section. Fabricated reviews
   are illegal in many jurisdictions.
3. **Do not send anything on the user's behalf.** Generate the copy; the user
   sends it. Cold contact rules differ by country (CAN-SPAM, GDPR, PECR,
   CASL, and TCPA for texts). `references/playbook.md` has the short version.
4. **Be polite to the free APIs.** Nominatim and Overpass are volunteer-run.
   The scripts already rate-limit; do not parallelise them.
5. **Placeholders are a sales problem, not just a code problem.** Always report
   the placeholder checklist to the user after generating a site.

## Voice agent

The agent can also work the phone. Full setup, costs and provider notes are in
`references/voice-agent.md` - read it before touching these scripts.

Three modes, and **which one applies is a consent question, not a preference**:

| Mode | Who dials | When to use it |
| --- | --- | --- |
| `receptionist` | The customer calls in | Answering the phone for a paying client. No consent issue. Recommend this first - it sells for $200-400/mo. |
| `speed-to-lead` | You, after they asked | They replied, texted back, or filled in the form. Needs a consent record. |
| cold outbound | You, uninvited | Gated behind an explicit override. Discourage it. |

```bash
node scripts/voice-setup.mjs --check                    # what is configured
node scripts/voice-server.mjs --port 8787 --out ./out   # webhook, must be running
node scripts/voice-setup.mjs --mode receptionist --in ./out/prospects.json --index 0 --owner "Manny"
node scripts/voice-consent.mjs grant --phone N --level inbound-request --source "how you got permission"
node scripts/voice-call.mjs --in ./out/prospects.json --all          # dry run
node scripts/voice-call.mjs --in ./out/prospects.json --all --live   # actually dials
node scripts/voice-log.mjs --sync --in ./out/prospects.json
```

### Running the voice locally

A fully self-hosted alternative to Vapi: local TTS (Piper), local STT
(whisper.cpp), and Claude or Ollama, bridged to Twilio Media Streams. Setup,
costs and limits are in `references/local-voice.md`.

```bash
node scripts/voice-local-check.mjs      # what is installed, how fast, and a sample to listen to
node scripts/audio-selftest.mjs         # verify the DSP - run after touching lib/voice/audio.mjs
node scripts/voice-local-server.mjs --port 8788 --mode receptionist --in ./out/prospects.json --index 0
```

The carrier is not optional - a phone call has to reach the phone network, so
Twilio still carries the audio. "Local" means the intelligence is yours. Do not
tell the user local means no telephony account.

Advise localising **TTS first** (largest cost, smallest quality gap once audio
is crushed to 8 kHz), **STT second** (audio never leaves their machine, which
is a real selling point), and the **model last** - it is the cheapest part of a
call and the one where quality matters most.

Warn about model licences before recommending any voice cloning: XTTS-v2 and
similar are non-commercial only. Piper (MIT) and Kokoro (Apache 2.0) are fine
for paid work. Never clone a real person's voice without their written consent.

Rules for the voice layer, on top of the ones above:

6. **Never place a live call without the user saying so in this conversation.**
   `voice-call.mjs` is dry-run by default. Keep it that way; show them the dry
   run first, every time.
7. **Never suggest bypassing the consent ledger.** If a number is blocked, the
   answer is to obtain permission and record it, not to pass
   `--override-consent`. Only mention that flag if the user asks about cold
   calling, and tell them what the exposure is when you do.
8. **The agent must always say it is an AI** when asked. Do not remove that
   instruction from the prompts, and do not add a human name presented as a
   real employee.
9. **Recording is off by default** because many states require all-party
   consent. Do not turn it on without telling the user why it matters.
10. **Always run `--dry-run` on `voice-setup.mjs` first** and show the user the
    prompt. It is the agent's entire behaviour, and it is worth reading.

## Reference

- `references/playbook.md` - pricing, what to say, objections, delivery, legal notes
- `references/deploy.md` - getting a demo online free, then onto the client's domain
- `references/voice-agent.md` - voice setup, costs, the three modes, and the TCPA problem
