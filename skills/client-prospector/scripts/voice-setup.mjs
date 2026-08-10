#!/usr/bin/env node
/**
 * Create or update the voice assistants on Vapi.
 *
 *   node scripts/voice-setup.mjs --check                     # what is configured?
 *   node scripts/voice-setup.mjs --mode outbound --dry-run   # print the payload
 *   node scripts/voice-setup.mjs --mode outbound --server-url https://x.trycloudflare.com
 *   node scripts/voice-setup.mjs --mode receptionist --in ./out/prospects.json --index 0
 */

import { firstMessage, receptionistPrompt, speedToLeadPrompt, toolDefinitions } from '../lib/voice/prompts.mjs';
import { VOICES, buildAssistant, createAssistant, listAssistants, listPhoneNumbers, updateAssistant } from '../lib/voice/vapi.mjs';
import { loadSeller } from '../lib/seller.mjs';
import { c, parseArgs, readJson, writeJson } from '../lib/io.mjs';

const args = parseArgs(process.argv.slice(2));

if (args.help) {
  console.log(`
${c.bold('voice-setup')} - create the assistants that do the talking

  --check                   Show which credentials and assistants exist
  --mode outbound           Callback agent for people who asked to be called
  --mode receptionist       Inbound agent that answers the phone for a client
  --in / --index            Prospect file and position (for either mode)
  --server-url URL          Public webhook URL from voice-server.mjs
  --voice ${Object.keys(VOICES).join(' | ')}
  --demo-url URL            Link the agent offers to text
  --dry-run                 Print the payload instead of sending it
  --update ID               Update an existing assistant rather than creating one
`);
  process.exit(0);
}

const env = {
  VAPI_API_KEY: process.env.VAPI_API_KEY,
  TWILIO_ACCOUNT_SID: process.env.TWILIO_ACCOUNT_SID,
  TWILIO_AUTH_TOKEN: process.env.TWILIO_AUTH_TOKEN,
  TWILIO_FROM_NUMBER: process.env.TWILIO_FROM_NUMBER,
  VOICE_WEBHOOK_SECRET: process.env.VOICE_WEBHOOK_SECRET,
};

if (args.check) {
  console.log(c.bold('Credentials\n'));
  for (const [key, value] of Object.entries(env)) {
    const required = key === 'VAPI_API_KEY';
    const mark = value ? c.green('set') : (required ? c.red('MISSING') : c.yellow('not set'));
    console.log(`  ${key.padEnd(22)} ${mark}${value ? c.dim(`  ${String(value).slice(0, 6)}...`) : ''}`);
  }
  console.log(c.dim('\n  Twilio is only needed for texting demo links and for your own phone number.'));

  if (!env.VAPI_API_KEY) {
    console.log(c.red('\nVAPI_API_KEY is required. See references/voice-agent.md'));
    process.exit(1);
  }
  const [assistants, numbers] = await Promise.all([listAssistants(), listPhoneNumbers()]);
  console.log(c.bold('\nAssistants\n'));
  for (const a of assistants || []) console.log(`  ${a.id}  ${a.name}`);
  if (!assistants?.length) console.log(c.dim('  none yet'));
  console.log(c.bold('\nPhone numbers\n'));
  for (const n of numbers || []) console.log(`  ${n.id}  ${n.number}${n.assistantId ? c.dim(` -> ${n.assistantId}`) : ''}`);
  if (!numbers?.length) console.log(c.dim('  none yet - buy one in the Vapi or Twilio dashboard'));
  process.exit(0);
}

const mode = args.mode === 'receptionist' ? 'receptionist' : 'outbound';
const seller = loadSeller(args);

let business = null;
if (args.in) {
  const data = readJson(args.in);
  business = args.name && args.name !== true
    ? data.prospects.find((p) => p.name.toLowerCase().includes(String(args.name).toLowerCase()))
    : data.prospects[Number(args.index) || 0];
  if (!business) {
    console.error(c.red(`No matching prospect in ${args.in}`));
    process.exit(1);
  }
} else if (args.business) {
  business = { name: String(args.business), niche: args.niche || 'generic', city: args.city || '', address: args.address || '', phone: args.phone || '', hours: args.hours || '' };
} else {
  console.error(c.red('Need a business: pass --in <prospects.json> or --business "Name" --niche plumber'));
  process.exit(1);
}

const demoUrl = args['demo-url'] === true ? '' : (args['demo-url'] || (seller.demoBase ? `${seller.demoBase.replace(/\/$/, '')}/${business.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}/` : ''));
const serverUrl = args['server-url'] === true ? '' : (args['server-url'] || process.env.VOICE_SERVER_URL || '');

if (!serverUrl && !args['dry-run']) {
  console.log(c.yellow('No --server-url given. The agent will be unable to text links, book callbacks or honour do-not-call requests.'));
  console.log(c.dim('Start scripts/voice-server.mjs, expose it, and pass the URL. Continuing anyway.\n'));
}

const assistant = buildAssistant({
  name: mode === 'receptionist' ? `Receptionist - ${business.name}` : `Callback agent - ${seller.business}`,
  systemPrompt: mode === 'receptionist'
    ? receptionistPrompt(business, {
      hoursText: business.hours || '',
      ownerName: args.owner === true ? '' : (args.owner || ''),
      bookingNote: args['booking-note'] === true ? '' : (args['booking-note'] || ''),
    })
    : speedToLeadPrompt(business, seller, { demoUrl }),
  firstMessage: firstMessage(mode, { prospect: business, seller, business }),
  tools: toolDefinitions({ serverUrl, mode }),
  serverUrl,
  voice: args.voice && args.voice !== true ? String(args.voice) : 'en-US-female-warm',
  maxDurationSeconds: mode === 'receptionist' ? 600 : 300,
  voicemailMessage: mode === 'outbound'
    ? `Hi, this is Sam calling for ${business.name} on behalf of ${seller.name} at ${seller.business}, about the sample website you asked us about. ${seller.name} can be reached on ${seller.phone}. Thanks.`
    : '',
});

if (args['dry-run']) {
  console.log(c.bold(`\n${mode} assistant payload\n`));
  console.log(JSON.stringify(assistant, null, 2));
  console.log(c.dim(`\nPrompt is ${assistant.model.messages[0].content.length} characters. Nothing was sent.`));
  process.exit(0);
}

const result = args.update && args.update !== true
  ? await updateAssistant(String(args.update), assistant)
  : await createAssistant(assistant);

console.log(`${c.green(args.update ? 'Updated' : 'Created')} ${c.bold(assistant.name)}`);
console.log(`  assistantId: ${c.bold(result.id)}`);

const configPath = writeJson(args.out || './voice-config.json', {
  mode,
  assistantId: result.id,
  business: business.name,
  demoUrl,
  serverUrl,
  updatedAt: new Date().toISOString(),
});
console.log(c.dim(`  saved to ${configPath}`));
console.log(c.dim(`\nTest it by calling your Vapi number, or:\n  node scripts/voice-call.mjs --assistant ${result.id} --to <your own number> --live`));
