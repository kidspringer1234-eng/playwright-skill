/**
 * Vapi client.
 *
 * Vapi orchestrates the speech pipeline - transcription, model, text to speech,
 * telephony - so this file only has to describe the assistant and place calls.
 *
 * API shapes drift. Every write goes through buildAssistant() first, and every
 * script supports --dry-run so you can read the exact payload before it is sent.
 * If a call is rejected, compare the printed payload against docs.vapi.ai.
 */

const BASE = process.env.VAPI_BASE_URL || 'https://api.vapi.ai';

export function apiKey() {
  const key = process.env.VAPI_API_KEY;
  if (!key) {
    throw new Error('VAPI_API_KEY is not set. Put it in your environment or a .env file - see references/voice-agent.md');
  }
  return key;
}

async function request(method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${apiKey()}`,
      ...(body && { 'Content-Type': 'application/json' }),
    },
    ...(body && { body: JSON.stringify(body) }),
  });

  const text = await res.text();
  let payload;
  try { payload = text ? JSON.parse(text) : null; } catch { payload = text; }

  if (!res.ok) {
    const detail = typeof payload === 'string' ? payload : JSON.stringify(payload);
    throw new Error(`Vapi ${method} ${path} failed (${res.status}): ${detail?.slice(0, 400)}`);
  }
  return payload;
}

/**
 * Voice matters more than people expect. A voice that is too polished reads as
 * a scam call; a slightly plain one gets taken seriously.
 */
export const VOICES = {
  'en-US-female-warm': { provider: '11labs', voiceId: 'sarah', stability: 0.5, similarityBoost: 0.75 },
  'en-US-male-plain': { provider: '11labs', voiceId: 'josh', stability: 0.55, similarityBoost: 0.7 },
  'en-GB-female': { provider: '11labs', voiceId: 'charlotte', stability: 0.5, similarityBoost: 0.75 },
  'cheap': { provider: 'playht', voiceId: 'jennifer' },
};

/**
 * Assemble an assistant. Defaults are tuned for phone latency: a fast model,
 * a short silence timeout, and a hard cap on call length so a stuck call
 * cannot quietly bill for an hour.
 */
export function buildAssistant({
  name,
  systemPrompt,
  firstMessage,
  tools = [],
  serverUrl = '',
  voice = 'en-US-female-warm',
  model = process.env.VOICE_MODEL || 'claude-sonnet-5',
  maxDurationSeconds = 300,
  voicemailMessage = '',
  recordingEnabled = false,
}) {
  return {
    name,
    firstMessage,
    firstMessageMode: 'assistant-speaks-first',
    model: {
      provider: 'anthropic',
      model,
      temperature: 0.3,
      messages: [{ role: 'system', content: systemPrompt }],
      ...(tools.length && { tools }),
    },
    voice: VOICES[voice] || VOICES['en-US-female-warm'],
    transcriber: { provider: 'deepgram', model: 'nova-2', language: 'en' },
    ...(serverUrl && { server: { url: serverUrl } }),
    endCallFunctionEnabled: true,
    endCallPhrases: ['goodbye', 'good bye', 'take care', 'have a good one'],
    silenceTimeoutSeconds: 20,
    maxDurationSeconds,
    backgroundSound: 'off',
    ...(voicemailMessage && {
      voicemailDetection: { provider: 'twilio', enabled: true },
      voicemailMessage,
    }),
    // Recording is off by default: many states require all-party consent to
    // record, and the transcript alone is enough to review a call.
    recordingEnabled,
    analysisPlan: {
      summaryPrompt: 'Summarise this call in two sentences: what the business said, and what happens next.',
      structuredDataPlan: {
        enabled: true,
        schema: {
          type: 'object',
          properties: {
            outcome: { type: 'string', enum: ['interested', 'callback-booked', 'not-interested', 'wrong-number', 'voicemail', 'gatekeeper', 'do-not-call'] },
            objection: { type: 'string', description: 'The main objection raised, if any' },
            callbackTime: { type: 'string', description: 'When they asked to be called back, if they did' },
          },
        },
      },
    },
  };
}

export const createAssistant = (assistant) => request('POST', '/assistant', assistant);
export const updateAssistant = (id, patch) => request('PATCH', `/assistant/${id}`, patch);
export const listAssistants = () => request('GET', '/assistant');
export const listPhoneNumbers = () => request('GET', '/phone-number');
export const getCall = (id) => request('GET', `/call/${id}`);
export const listCalls = (limit = 100) => request('GET', `/call?limit=${limit}`);

/** Place an outbound call. Consent is checked by the caller, not here. */
export const createCall = ({ assistantId, phoneNumberId, number, name = '', metadata = {} }) =>
  request('POST', '/call', {
    assistantId,
    phoneNumberId,
    customer: { number, ...(name && { name }) },
    ...(Object.keys(metadata).length && { metadata }),
  });

/** Attach a Twilio number you already own, so you keep control of the number. */
export const importTwilioNumber = ({ number, accountSid, authToken, assistantId }) =>
  request('POST', '/phone-number', {
    provider: 'twilio',
    number,
    twilioAccountSid: accountSid,
    twilioAuthToken: authToken,
    ...(assistantId && { assistantId }),
  });

/** Rough cost per minute, all in. Verify against current provider pricing. */
export const COST_PER_MINUTE_USD = 0.12;
