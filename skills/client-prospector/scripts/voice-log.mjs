#!/usr/bin/env node
/**
 * Review what the voice agent actually did, and write outcomes back onto the
 * prospect list so the next run knows who to leave alone.
 *
 *   node scripts/voice-log.mjs                       # recent calls
 *   node scripts/voice-log.mjs --transcript <callId> # read one in full
 *   node scripts/voice-log.mjs --sync --in ./out/prospects.json
 */

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { getCall, listCalls } from '../lib/voice/vapi.mjs';
import { loadLedger, markDoNotCall, saveLedger } from '../lib/consent.mjs';
import { c, parseArgs, readJson, toCsv, writeFile, writeJson } from '../lib/io.mjs';

const args = parseArgs(process.argv.slice(2));

if (args.help) {
  console.log(`
${c.bold('voice-log')} - what happened on the calls

  --limit 25                  How many recent calls to show
  --transcript <callId>       Print one call in full
  --sync --in prospects.json  Write outcomes back onto the prospect list
  --events ./out/call-events.jsonl   Read the local webhook log instead of the API
`);
  process.exit(0);
}

const digits = (phone) => String(phone || '').replace(/[^\d]/g, '').replace(/^1(?=\d{10}$)/, '');

/** One call in full - the only reliable way to tell if the prompt is working. */
if (args.transcript && args.transcript !== true) {
  const call = await getCall(String(args.transcript));
  console.log(c.bold(`\n${call.customer?.name || call.customer?.number || call.id}`));
  console.log(c.dim(`${call.status} - ${call.endedReason || ''} - ${call.startedAt || ''}`));
  if (call.analysis?.summary) console.log(`\n${c.bold('Summary')}\n${call.analysis.summary}`);
  if (call.analysis?.structuredData) console.log(`\n${c.bold('Outcome')}\n${JSON.stringify(call.analysis.structuredData, null, 2)}`);
  console.log(`\n${c.bold('Transcript')}\n${call.transcript || c.dim('(none)')}`);
  process.exit(0);
}

/** Local webhook log - works with no API key, and captures tool calls the API summary omits. */
const eventsPath = resolve(args.events || './out/call-events.jsonl');
if (args.events || !process.env.VAPI_API_KEY) {
  if (!existsSync(eventsPath)) {
    console.error(c.red(`No event log at ${eventsPath}, and VAPI_API_KEY is not set.`));
    console.error(c.dim('Run scripts/voice-server.mjs while calls are in progress to capture events.'));
    process.exit(1);
  }
  const events = readFileSync(eventsPath, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line));
  const byType = events.reduce((acc, e) => ({ ...acc, [e.type]: (acc[e.type] || 0) + 1 }), {});

  console.log(c.bold('\nLocal event log\n'));
  for (const [type, count] of Object.entries(byType)) console.log(`  ${String(count).padStart(4)}  ${type}`);

  const messages = events.filter((e) => e.type === 'message');
  if (messages.length) {
    console.log(c.bold('\nMessages taken\n'));
    for (const m of messages.slice(-15)) {
      const urgent = m.urgency === 'emergency' ? c.red('URGENT ') : '';
      console.log(`  ${urgent}${c.bold(m.name || 'unknown')} ${m.phone || ''} ${c.dim(`- ${String(m.reason || '').slice(0, 60)}`)}`);
    }
  }

  const callbacks = events.filter((e) => e.type === 'callback');
  if (callbacks.length) {
    console.log(c.bold('\nCallbacks booked\n'));
    for (const cb of callbacks.slice(-15)) console.log(`  ${c.bold(cb.business || cb.phone)} ${c.cyan(cb.when)} ${c.dim(cb.note || '')}`);
  }

  const outcomes = events.filter((e) => e.type === 'outcome');
  if (outcomes.length) {
    console.log(c.bold('\nOutcomes\n'));
    for (const o of outcomes.slice(-20)) console.log(`  ${String(o.outcome).padEnd(16)} ${c.bold(String(o.business || '').slice(0, 28))} ${c.dim(String(o.summary || '').slice(0, 60))}`);
  }
  console.log(c.dim(`\n${events.length} event(s) in ${eventsPath}`));
  process.exit(0);
}

// API path.
const calls = (await listCalls(Number(args.limit) || 25)) || [];
if (!calls.length) {
  console.log(c.dim('No calls yet.'));
  process.exit(0);
}

console.log(c.bold(`\n${calls.length} recent call(s)\n`));
console.log(c.dim('WHEN              BUSINESS                     MINS  OUTCOME'));

const rows = [];
for (const call of calls) {
  const started = call.startedAt ? new Date(call.startedAt) : null;
  const minutes = call.startedAt && call.endedAt
    ? ((new Date(call.endedAt) - new Date(call.startedAt)) / 60000).toFixed(1)
    : '-';
  const outcome = call.analysis?.structuredData?.outcome || call.endedReason || call.status || '';
  const name = call.customer?.name || call.customer?.number || call.id.slice(0, 8);

  const colour = /interested|callback/.test(outcome) ? c.green
    : /do-not-call|not-interested/.test(outcome) ? c.red
      : c.dim;

  console.log(`${(started ? started.toLocaleString() : '').padEnd(18).slice(0, 18)}${String(name).padEnd(29).slice(0, 29)}${String(minutes).padStart(4)}  ${colour(outcome)}`);

  rows.push({
    callId: call.id,
    name,
    phone: call.customer?.number || '',
    startedAt: call.startedAt || '',
    minutes,
    outcome,
    objection: call.analysis?.structuredData?.objection || '',
    callbackTime: call.analysis?.structuredData?.callbackTime || '',
    summary: call.analysis?.summary || '',
  });
}

const totalMinutes = rows.reduce((sum, r) => sum + (Number(r.minutes) || 0), 0);
console.log(c.dim(`\n${totalMinutes.toFixed(1)} minutes total`));

const csvPath = writeFile(args.out || './out/calls.csv', toCsv(rows, ['startedAt', 'name', 'phone', 'minutes', 'outcome', 'objection', 'callbackTime', 'summary', 'callId']));
console.log(c.green(`Saved ${csvPath}`));

// Write outcomes back onto the prospect list, and honour do-not-call.
if (args.sync && args.in) {
  const data = readJson(args.in);
  const ledger = loadLedger(args.consent || './consent.json');
  const byPhone = new Map(rows.map((r) => [digits(r.phone), r]));
  let updated = 0;
  let blocked = 0;

  for (const prospect of data.prospects) {
    const row = byPhone.get(digits(prospect.phone));
    if (!row) continue;
    prospect.callOutcome = row.outcome;
    prospect.callSummary = row.summary;
    prospect.calledAt = row.startedAt;
    updated++;
    if (row.outcome === 'do-not-call') {
      markDoNotCall(ledger, prospect.phone, 'requested during AI call');
      prospect.score -= 1000;
      blocked++;
    }
  }
  saveLedger(ledger);
  writeJson(args.in, data);
  console.log(c.green(`Synced ${updated} prospect(s)`) + (blocked ? c.red(`, ${blocked} added to do-not-call`) : ''));
}
