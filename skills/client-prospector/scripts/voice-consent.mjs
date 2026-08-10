#!/usr/bin/env node
/**
 * Manage the consent ledger that gates every outbound AI call.
 *
 *   node scripts/voice-consent.mjs list
 *   node scripts/voice-consent.mjs grant --phone "(555) 010-1234" \
 *     --level inbound-request --source "replied 'call me' to demo email" --business "Joe's Plumbing"
 *   node scripts/voice-consent.mjs block --phone "(555) 010-1234" --reason "asked not to be contacted"
 *   node scripts/voice-consent.mjs check --phone "(555) 010-1234"
 */

import { CONSENT_LEVELS, canCall, grantConsent, loadLedger, markDoNotCall, saveLedger } from '../lib/consent.mjs';
import { c, parseArgs } from '../lib/io.mjs';

const args = parseArgs(process.argv.slice(2));
const command = args._[0];
const ledger = loadLedger(args.consent || './consent.json');

const usage = `
${c.bold('voice-consent')} - who you are allowed to call

  list                      Show every record
  check   --phone N         Would an outbound call be allowed?
  grant   --phone N --level L --source "how you got permission" [--business "Name"]
  block   --phone N [--reason "..."]

Levels, strongest first: ${CONSENT_LEVELS.slice().reverse().join(', ')}

  inbound-request   They contacted you and asked for a call. Expires after 30 days.
  express-written   They agreed in writing. Expires after 180 days.
  express-oral      They agreed on a call. Expires after 30 days. Note who heard it.
  existing-client   Paying client, servicing their account. Does not expire.
  do-not-call       Permanent. Cannot be undone by this tool.
`;

if (!command || args.help) {
  console.log(usage);
  process.exit(args.help ? 0 : 1);
}

const phone = args.phone && args.phone !== true ? String(args.phone) : null;

try {
  run();
} catch (err) {
  console.error(c.red(err.message));
  process.exit(1);
}

function run() {
switch (command) {
  case 'list': {
    const records = Object.values(ledger.records);
    if (!records.length) {
      console.log(c.dim('Ledger is empty. No outbound AI calls are permitted until you add consent records.'));
      break;
    }
    console.log(c.dim('PHONE            LEVEL             STATUS   BUSINESS / SOURCE'));
    for (const record of records.sort((a, b) => a.level.localeCompare(b.level))) {
      const gate = canCall(ledger, record.phone);
      const status = gate.allowed ? c.green('callable') : c.red('blocked ');
      console.log(`${String(record.phone).padEnd(16).slice(0, 16)} ${record.level.padEnd(17)} ${status} ${record.business || ''}${record.business ? ' - ' : ''}${c.dim(String(record.source).slice(0, 50))}`);
    }
    console.log(c.dim(`\n${records.length} record(s) in ${ledger.path}`));
    break;
  }

  case 'check': {
    if (!phone) { console.error(c.red('--phone is required')); process.exit(1); }
    const gate = canCall(ledger, phone);
    console.log(gate.allowed
      ? `${c.green('ALLOWED')} ${phone} - ${gate.level} (${gate.reason})`
      : `${c.red('BLOCKED')} ${phone} - ${gate.reason}`);
    process.exit(gate.allowed ? 0 : 1);
  }

  case 'grant': {
    if (!phone || !args.level || !args.source) {
      console.error(c.red('grant needs --phone, --level and --source'));
      console.log(usage);
      process.exit(1);
    }
    const record = grantConsent(ledger, {
      phone,
      level: String(args.level),
      source: String(args.source),
      business: args.business === true ? '' : (args.business || ''),
      by: args.by === true ? '' : (args.by || process.env.USER || ''),
    });
    saveLedger(ledger);
    console.log(`${c.green('Recorded')} ${record.phone} as ${c.bold(record.level)}`);
    console.log(c.dim(`  source: ${record.source}`));
    break;
  }

  case 'block': {
    if (!phone) { console.error(c.red('--phone is required')); process.exit(1); }
    markDoNotCall(ledger, phone, args.reason === true ? undefined : args.reason);
    saveLedger(ledger);
    console.log(`${c.red('Do-not-call')} ${phone} - permanent, and it cannot be undone here.`);
    break;
  }

  default:
    console.error(c.red(`Unknown command "${command}"`));
    console.log(usage);
    process.exit(1);
}
}
