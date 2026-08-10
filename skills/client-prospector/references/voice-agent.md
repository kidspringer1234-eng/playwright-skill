# Giving the agent a voice

Three things the voice agent can do, in order of how much money they make and
how little trouble they cause.

| Mode | Who dials | Legal exposure | What it is worth |
| --- | --- | --- | --- |
| **Receptionist** (inbound) | The customer | Effectively none | $200-400/mo per client |
| **Speed-to-lead** (callback) | You, after they ask | Low, with a consent record | Converts 3-5x a cold call |
| **Cold outbound** | You, uninvited | High. See below. | Rarely worth it |

The setup below is the same for all three. What changes is the consent gate.

## Why the ordering is not squeamishness

In February 2024 the FCC ruled that AI-generated voices count as "artificial"
under the TCPA. Artificial-voice calls to a mobile without prior express
consent carry statutory damages of $500 to $1,500 **per call**, and they are a
favourite of plaintiff firms because the damages are per-call and provable from
your own logs.

The specific problem for this use case: you are calling small trades. Their
"business number" is usually a mobile. So the exact list this skill generates is
the list most likely to be mobiles, and cold-dialling it with a bot is the
worst-case configuration.

Meanwhile the inbound receptionist has none of that exposure, is the thing
clients will actually pay monthly for, and is a far better business than
selling $500 sites one at a time. Build that first.

## What you need

| Thing | Why | Rough cost |
| --- | --- | --- |
| [Vapi](https://vapi.ai) account | Runs the speech pipeline | ~$0.05/min platform |
| Model, speech-to-text, text-to-speech | Billed through Vapi | ~$0.05-0.10/min combined |
| A phone number | Twilio, or buy one in Vapi | ~$1-2/mo + ~$0.014/min |
| A public URL for the webhook | So the agent can text links and take messages | free (cloudflared/ngrok) |

Budget roughly **$0.10-0.15 a minute all in**. A 3 minute call is about 40
cents. Verify against current pricing - these change.

Vapi is the recommendation because it handles interruption, endpointing and
latency, which are most of the work and none of the fun. Retell and Bland are
close substitutes. If you want to own the stack, Twilio ConversationRelay plus
your own model is the DIY path, and it is a lot more work.

## Setup

```bash
cd skills/client-prospector

export VAPI_API_KEY=...              # required
export TWILIO_ACCOUNT_SID=...        # for texting demo links
export TWILIO_AUTH_TOKEN=...
export TWILIO_FROM_NUMBER=+1555...
export VOICE_WEBHOOK_SECRET=$(openssl rand -hex 16)
export OWNER_ALERT_NUMBER=+1555...   # receptionist texts emergencies here

node scripts/voice-setup.mjs --check
```

Start the webhook and expose it:

```bash
node scripts/voice-server.mjs --port 8787 --out ./out &
npx cloudflared tunnel --url http://localhost:8787
```

Without the webhook the agent can still talk, but it cannot text a link, book a
callback, take a message, or honour a do-not-call request. Do not run it live
without one.

## Mode 1: the receptionist (build this first)

Answers the phone for a client business when the owner is under a sink.

```bash
node scripts/voice-setup.mjs --mode receptionist \
  --in ./out/prospects.json --index 0 \
  --owner "Manny" --booking-note "Two vans, usually same-week availability" \
  --server-url https://your-tunnel.trycloudflare.com
```

Point a phone number at the returned assistant id in the Vapi dashboard, and
call it yourself. Then listen to the recording of yourself being difficult.

It takes name, number, what they need, address and urgency, then texts
`OWNER_ALERT_NUMBER` immediately if it is an emergency. It will never quote a
price, promise a time, diagnose a problem, or take card details - those are
the four ways an answering service loses someone their customer.

**How to sell it.** Not as AI. As "your phone gets answered when you are on a
job." Ask the owner how many calls they miss in a week and what an average job
is worth. That number is your price justification, and they will say it out
loud themselves. $200-400/mo is normal, and it beats $500 once.

Say plainly that it is an AI answering service. Owners are fine with it; being
caught concealing it is what damages you.

## Mode 2: speed-to-lead (the outbound one worth running)

Not a cold call. Someone replied to your email, texted back, or filled in the
demo form. You call them within a couple of minutes while they are still
looking at the page.

Record how you got permission, then dial:

```bash
node scripts/voice-consent.mjs grant \
  --phone "(555) 010-1234" --level inbound-request \
  --source "replied 'call me' to demo email 2026-08-10" \
  --business "Delgado & Sons Plumbing"

node scripts/voice-call.mjs --in ./out/prospects.json --all        # dry run
node scripts/voice-call.mjs --in ./out/prospects.json --all --live
```

`voice-call.mjs` is dry run unless you pass `--live`. It refuses numbers with
no consent record, refuses do-not-call numbers permanently, refuses to dial
outside 8am-8pm, and estimates the spend before you commit.

The agent's job is to book ten minutes with you, not to close. A bot that tries
to close sounds like a bot trying to close.

## Mode 3: cold outbound

Supported, gated, and not recommended:

```bash
node scripts/voice-call.mjs --in ./out/prospects.json --all \
  --override-consent "written B2B agreement, verified landlines only"
```

Your stated reason is written into the ledger against every number, so there is
an audit trail. Do-not-call entries are never overridden by this flag.

Before you use it, know which of these is your lawful basis: consent you hold,
a business-to-business exemption that actually applies where you trade, or
confirmed landlines in a jurisdiction that permits it. "Everyone does it" is
not one, and your own call logs are the evidence against you.

## Reviewing calls

```bash
node scripts/voice-log.mjs                                  # recent calls
node scripts/voice-log.mjs --transcript <callId>            # read one in full
node scripts/voice-log.mjs --sync --in ./out/prospects.json # outcomes onto the list
```

`--sync` writes outcomes back and moves anyone who asked to be left alone onto
the do-not-call list automatically.

Read the first twenty transcripts in full. Voice agents fail in ways you cannot
predict from the prompt - talking over people, mishearing numbers, answering a
question that was not asked. Every fix goes in `lib/voice/prompts.mjs`.

## Recording

Off by default. Many states require all-party consent to record a call, and the
transcript is enough to review performance. If you turn it on
(`recordingEnabled: true`), add a disclosure to the first message and check the
rules in every state you call.

## Things that will bite you

- **Latency is the whole experience.** Over about 1.5 seconds to first word and
  people start talking over the agent. Keep the prompt tight and use a fast
  model - `claude-haiku-4-5-20251001` if Sonnet feels slow.
- **The agent will read a URL aloud** if you let it. The prompt forbids it and
  offers to text instead; keep that rule if you rewrite.
- **Voicemail eats your budget.** Voicemail detection is on for outbound, with a
  fixed short message. Check it works before running a batch.
- **Set a spend limit in the Vapi dashboard on day one.** A loop that redials
  is a bill, not an error message.
- **Test on your own phone.** Twenty times, being deliberately awkward: silence,
  interruption, "who is this?", "take me off your list", talking over it.
- **`maxDurationSeconds` is a cost cap, not a UX setting.** It is 300 for
  outbound and 600 for the receptionist so a stuck call cannot bill for an hour.

## Cost sanity check

100 speed-to-lead calls averaging 2.5 minutes ≈ **$30**. If that books five
conversations and closes two $500 sites, the phone bill is a rounding error.
The receptionist is the opposite shape: a client's 40 calls a month is about
$15 of usage against $300 of revenue. That is the business.
