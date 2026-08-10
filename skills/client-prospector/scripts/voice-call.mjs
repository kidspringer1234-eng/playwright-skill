#!/usr/bin/env node
/**
 * Place outbound calls with the voice agent.
 *
 * Dry run by default - it shows you exactly who would be dialled and why each
 * one is or is not permitted. Add --live to actually place calls.
 *
 *   node scripts/voice-call.mjs --in ./out/prospects.json --all
 *   node scripts/voice-call.mjs --to "(555) 010-1234" --live
 */

import { canCall, grantConsent, loadLedger, saveLedger, withinCallingHours } from '../lib/consent.mjs';
import { COST_PER_MINUTE_USD, createCall, listPhoneNumbers } from '../lib/voice/vapi.mjs';
import { toE164 } from '../lib/voice/twilio.mjs';
import { loadSeller } from '../lib/seller.mjs';
import { c, parseArgs, readJson, slugify } from '../lib/io.mjs';
import { existsSync } from 'node:fs';

const args = parseArgs(process.argv.slice(2));

if (args.help) {
  console.log(`
${c.bold('voice-call')} - dial prospects with the voice agent

  --in ./out/prospects.json   Prospect list
  --index 0 | --all           One prospect, or every consenting one
  --top 10                    Cap for --all
  --to "(555) 010-1234"       Dial a single number directly (testing)
  --assistant ID              Assistant to use (default: from voice-config.json)
  --number ID                 Vapi phone number id (default: your first one)
  --live                      Actually place the calls. Without this, dry run.
  --gap 45                    Seconds between calls (default 45)
  --override-consent "reason" Dial numbers with no consent record. Read below.

${c.bold('About --override-consent')}
Outbound AI voice calls are restricted. The FCC treats AI-generated voices as
"artificial" under the TCPA: calling a mobile with one, without prior express
consent, carries statutory damages per call, and most small-business numbers
are mobiles. This flag exists because some callers do have a lawful basis -
a written B2B agreement, a jurisdiction with different rules, calls to a
landline you have confirmed. It records your stated reason in the ledger so
there is an audit trail. Use it knowing it is your exposure, not the tool's.
`);
  process.exit(0);
}

const seller = loadSeller(args);
const ledger = loadLedger(args.consent || './consent.json');
const gapSeconds = Number(args.gap) || 45;
const live = Boolean(args.live);

const configPath = args.config || './voice-config.json';
const config = existsSync(configPath) ? readJson(configPath) : {};
const assistantId = (args.assistant && args.assistant !== true) ? String(args.assistant) : config.assistantId;

if (!assistantId) {
  console.error(c.red('No assistant. Run voice-setup.mjs first, or pass --assistant <id>.'));
  process.exit(1);
}

// Build the target list.
let targets = [];
if (args.to && args.to !== true) {
  targets = [{ name: args.business || 'Direct dial', phone: String(args.to), niche: 'generic', city: '' }];
} else if (args.in) {
  const data = readJson(args.in);
  const list = (data.prospects || []).filter((p) => p.phone);
  targets = args.all ? list.slice(0, Number(args.top) || 10) : [list[Number(args.index) || 0]].filter(Boolean);
} else {
  console.error(c.red('Need --in <prospects.json> or --to <number>.'));
  process.exit(1);
}

if (!targets.length) {
  console.error(c.red('No prospects with a phone number.'));
  process.exit(1);
}

// Record an explicit override as a consent entry, so the reason is auditable.
if (args['override-consent'] && args['override-consent'] !== true) {
  let overridden = 0;
  let refused = 0;
  for (const target of targets) {
    const gate = canCall(ledger, target.phone);
    if (gate.level === 'do-not-call') { refused++; continue; } // Never overridable.
    if (!gate.allowed) {
      grantConsent(ledger, {
        phone: target.phone,
        level: 'express-oral',
        source: `OVERRIDE: ${args['override-consent']}`,
        business: target.name,
        by: seller.name,
      });
      overridden++;
    }
  }
  saveLedger(ledger);
  console.log(c.yellow(`Consent overridden for ${overridden} number(s), reason recorded in the ledger.`));
  if (refused) console.log(c.red(`${refused} do-not-call number(s) left blocked - that cannot be overridden.`));
  console.log('');
}

// Check the clock once - quiet-hours rules are about when the phone rings.
const hours = withinCallingHours(new Date());
if (!hours.ok) {
  console.log(c.yellow(`Heads up: it is ${hours.reason}. Most quiet-hours rules run 8am to 9pm local to the person you are calling.`));
  if (live && !args['ignore-hours']) {
    console.log(c.red('Refusing to place live calls outside calling hours. Pass --ignore-hours if the callee is in another timezone.'));
    process.exit(1);
  }
}

let phoneNumberId = args.number && args.number !== true ? String(args.number) : null;
if (live && !phoneNumberId) {
  const numbers = await listPhoneNumbers();
  phoneNumberId = numbers?.[0]?.id;
  if (!phoneNumberId) {
    console.error(c.red('No phone number on the Vapi account. Buy or import one first.'));
    process.exit(1);
  }
  console.log(c.dim(`Calling from ${numbers[0].number}\n`));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const allowed = [];
const blocked = [];

for (const target of targets) {
  const gate = canCall(ledger, target.phone);
  (gate.allowed ? allowed : blocked).push({ target, gate });
}

console.log(c.bold(`${targets.length} target(s): ${c.green(`${allowed.length} callable`)}, ${c.red(`${blocked.length} blocked`)}\n`));

for (const { target, gate } of blocked) {
  console.log(`${c.red('SKIP')} ${String(target.name).padEnd(28).slice(0, 28)} ${String(target.phone).padEnd(16)} ${c.dim(gate.reason)}`);
}
if (blocked.length) {
  console.log(c.dim('\nTo permit one of these, record how you got permission:'));
  console.log(c.dim(`  node scripts/voice-consent.mjs grant --phone "${blocked[0].target.phone}" --level inbound-request --source "replied to demo email asking for a call"\n`));
}

if (!allowed.length) {
  console.log(c.yellow('Nothing to dial.'));
  process.exit(0);
}

if (!live) {
  console.log(c.bold('\nDry run - these would be called:\n'));
  for (const { target, gate } of allowed) {
    console.log(`${c.green('CALL')} ${String(target.name).padEnd(28).slice(0, 28)} ${toE164(target.phone).padEnd(16)} ${c.dim(`${gate.level}: ${gate.reason}`)}`);
  }
  const estimate = (allowed.length * 2.5 * COST_PER_MINUTE_USD).toFixed(2);
  console.log(c.dim(`\nEstimated cost at ~2.5 min per call: about $${estimate}`));
  console.log(c.dim(`Add --live to place these calls, ${gapSeconds}s apart.`));
  process.exit(0);
}

console.log(c.bold('\nPlacing calls\n'));
const placed = [];

for (const [i, { target, gate }] of allowed.entries()) {
  process.stdout.write(`${c.dim(`[${i + 1}/${allowed.length}]`)} ${String(target.name).padEnd(28).slice(0, 28)} `);
  try {
    const call = await createCall({
      assistantId,
      phoneNumberId,
      number: toE164(target.phone),
      name: target.name,
      metadata: {
        businessName: target.name,
        prospectPhone: target.phone,
        demoUrl: config.demoUrl ? `${String(config.demoUrl).replace(/\/$/, '')}` : (seller.demoBase ? `${seller.demoBase.replace(/\/$/, '')}/${slugify(target.name)}/` : ''),
        sellerName: seller.name,
        sellerPhone: seller.phone,
        consentLevel: gate.level,
      },
    });
    placed.push({ id: call.id, name: target.name });
    console.log(c.green(`dialing  ${call.id}`));
  } catch (err) {
    console.log(c.red(`failed: ${err.message.slice(0, 80)}`));
  }
  if (i < allowed.length - 1) await sleep(gapSeconds * 1000);
}

console.log(`\n${c.green(`${placed.length} call(s) placed.`)}`);
console.log(c.dim('Review them once they finish:  node scripts/voice-log.mjs'));
