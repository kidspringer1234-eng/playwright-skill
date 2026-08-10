#!/usr/bin/env node
/**
 * Webhook server for the voice agent.
 *
 * The agent calls tools mid-conversation - texting a demo link, booking a
 * callback, marking someone do-not-call. Those arrive here as HTTP POSTs and
 * must be answered in under a second or the caller hears dead air.
 *
 * Usage:
 *   node scripts/voice-server.mjs --port 8787 --out ./out
 *   npx untun tunnel http://localhost:8787      # or ngrok/cloudflared
 *
 * Then pass the public URL to voice-setup.mjs as --server-url.
 */

import { createServer } from 'node:http';
import { appendFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadLedger, markDoNotCall, saveLedger } from '../lib/consent.mjs';
import { sendSms, toE164 } from '../lib/voice/twilio.mjs';
import { c, parseArgs } from '../lib/io.mjs';

const args = parseArgs(process.argv.slice(2));
const port = Number(args.port) || Number(process.env.PORT) || 8787;
const outDir = args.out || './out';
const consentPath = args.consent || './consent.json';
const logPath = resolve(outDir, 'call-events.jsonl');

/** Shared secret so a stray request cannot mark your list do-not-call. */
const SECRET = process.env.VOICE_WEBHOOK_SECRET || '';
if (!SECRET) {
  console.log(c.yellow('VOICE_WEBHOOK_SECRET is not set - the webhook is unauthenticated.'));
  console.log(c.dim('Set it, and pass the same value to voice-setup.mjs, before exposing this publicly.\n'));
}

mkdirSync(resolve(outDir), { recursive: true });

function logEvent(event) {
  // Append only. Rewriting the whole file per event is both O(n^2) and a good
  // way to lose the log to a crash midway through a write.
  appendFileSync(logPath, `${JSON.stringify({ at: new Date().toISOString(), ...event })}\n`);
}

/** Each returns the string the agent will say next. Keep them short - they are spoken. */
const handlers = {
  async send_demo_link({ phone }, meta) {
    const url = meta.demoUrl;
    if (!url) return 'I do not have a link to send yet, but I will make sure it gets to you.';
    const target = phone || meta.prospectPhone;
    if (!target) return 'What is the best mobile number to text it to?';

    const body = `Here is the sample website for ${meta.businessName || 'your business'}: ${url}\n\n- ${meta.sellerName || ''}${meta.sellerPhone ? ` ${meta.sellerPhone}` : ''}\nReply STOP to opt out.`;
    try {
      await sendSms({ to: target, body });
      logEvent({ type: 'sms-sent', to: toE164(target), callId: meta.callId });
      return 'Sent. It should come through in a few seconds.';
    } catch (err) {
      logEvent({ type: 'sms-failed', to: target, error: err.message, callId: meta.callId });
      return 'I could not send that just now, but I will make sure you get the link.';
    }
  },

  async book_callback({ when, phone, note }, meta) {
    logEvent({ type: 'callback', when, phone: phone || meta.prospectPhone, note, business: meta.businessName, callId: meta.callId });
    return `Thanks, I have put you down for ${when}. Someone will call you then.`;
  },

  async mark_do_not_call({ reason }, meta) {
    const phone = meta.prospectPhone;
    if (phone) {
      const ledger = loadLedger(consentPath);
      markDoNotCall(ledger, phone, reason || 'requested during call');
      saveLedger(ledger);
    }
    logEvent({ type: 'do-not-call', phone, reason, business: meta.businessName, callId: meta.callId });
    return 'Understood, I have taken you off our list. Sorry to have bothered you.';
  },

  async record_outcome({ outcome, summary }, meta) {
    logEvent({ type: 'outcome', outcome, summary, business: meta.businessName, phone: meta.prospectPhone, callId: meta.callId });
    return 'Noted.';
  },

  async take_message({ name, phone, reason, address, urgency }, meta) {
    logEvent({ type: 'message', name, phone, reason, address, urgency: urgency || 'no-rush', business: meta.businessName, callId: meta.callId });
    // An emergency the owner never sees is worse than no answering service at all.
    if (urgency === 'emergency' && process.env.OWNER_ALERT_NUMBER) {
      try {
        await sendSms({
          to: process.env.OWNER_ALERT_NUMBER,
          body: `URGENT - ${name} (${phone})${address ? ` at ${address}` : ''}: ${reason}`,
        });
      } catch { /* the message is logged either way */ }
    }
    return urgency === 'emergency'
      ? 'I have marked this as urgent and someone will call you straight back.'
      : 'Thank you, I have got all that. Someone will get back to you shortly.';
  },
};

function readBody(req) {
  return new Promise((resolveBody, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 1e6) { reject(new Error('payload too large')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => resolveBody(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const server = createServer(async (req, res) => {
  const json = (status, payload) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(payload));
  };

  if (req.method === 'GET' && req.url === '/health') return json(200, { ok: true });
  if (req.method !== 'POST') return json(405, { error: 'POST only' });

  if (SECRET && req.headers['x-vapi-secret'] !== SECRET) {
    return json(401, { error: 'bad secret' });
  }

  let payload;
  try {
    payload = JSON.parse(await readBody(req));
  } catch {
    return json(400, { error: 'invalid JSON' });
  }

  const message = payload.message || payload;
  const meta = { ...(message.call?.metadata || {}), callId: message.call?.id };

  // End-of-call report: log and move on.
  if (message.type === 'end-of-call-report') {
    logEvent({
      type: 'call-ended',
      callId: meta.callId,
      business: meta.businessName,
      endedReason: message.endedReason,
      durationSeconds: message.call?.duration,
      summary: message.analysis?.summary,
      structured: message.analysis?.structuredData,
      transcript: message.transcript,
    });
    console.log(`${c.dim(new Date().toLocaleTimeString())} ${c.bold('call ended')} ${meta.businessName || ''} ${c.dim(message.endedReason || '')}`);
    return json(200, { ok: true });
  }

  // Tool calls. Vapi has used several envelope shapes; accept the common ones.
  const calls = message.toolCalls || message.toolCallList
    || (message.functionCall ? [{ id: message.functionCall.name, function: message.functionCall }] : []);

  if (!calls.length) return json(200, { ok: true });

  const results = [];
  for (const call of calls) {
    const name = call.function?.name || call.name;
    const rawArgs = call.function?.arguments ?? call.arguments ?? {};
    const parsedArgs = typeof rawArgs === 'string' ? JSON.parse(rawArgs || '{}') : rawArgs;
    const handler = handlers[name];

    console.log(`${c.dim(new Date().toLocaleTimeString())} ${c.cyan(name)} ${c.dim(JSON.stringify(parsedArgs).slice(0, 120))}`);

    if (!handler) {
      results.push({ toolCallId: call.id, result: 'Sorry, I cannot do that right now.' });
      continue;
    }
    try {
      results.push({ toolCallId: call.id, result: await handler(parsedArgs, meta) });
    } catch (err) {
      console.error(c.red(`  ${name} failed: ${err.message}`));
      logEvent({ type: 'tool-error', tool: name, error: err.message, callId: meta.callId });
      results.push({ toolCallId: call.id, result: 'Sorry, something went wrong on my end.' });
    }
  }

  json(200, { results });
});

server.listen(port, () => {
  console.log(`${c.green('Voice webhook listening')} on http://localhost:${port}`);
  console.log(c.dim(`Events -> ${logPath}`));
  console.log(c.dim(`Consent ledger -> ${resolve(consentPath)}`));
  console.log(c.dim('\nExpose it with:  npx untun tunnel http://localhost:' + port));
});
