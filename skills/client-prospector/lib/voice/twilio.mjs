/** Twilio REST, just enough to text a demo link. No SDK, no dependency. */

const BASE = 'https://api.twilio.com/2010-04-01';

function credentials() {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM_NUMBER;
  if (!sid || !token || !from) {
    throw new Error('Texting needs TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM_NUMBER. See references/voice-agent.md');
  }
  return { sid, token, from };
}

/** E.164, which is the only format telephony APIs reliably accept. */
export function toE164(raw, defaultCountry = '1') {
  const digits = String(raw || '').replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) return digits;
  const bare = digits.replace(/^0+/, '');
  if (bare.length === 10 && defaultCountry === '1') return `+1${bare}`;
  if (bare.startsWith(defaultCountry)) return `+${bare}`;
  return `+${defaultCountry}${bare}`;
}

export async function sendSms({ to, body }) {
  const { sid, token, from } = credentials();
  const res = await fetch(`${BASE}/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ To: toE164(to), From: from, Body: body }),
  });
  const payload = await res.json();
  if (!res.ok) throw new Error(`Twilio SMS failed (${res.status}): ${payload.message || JSON.stringify(payload)}`);
  return payload;
}
