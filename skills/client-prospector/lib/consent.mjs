/**
 * Consent ledger and do-not-call list.
 *
 * Every outbound AI voice call is checked against this file. It is the single
 * gate between "a useful callback bot" and "an expensive TCPA problem", so it
 * fails closed: no record, no call.
 *
 * Consent states, strongest to weakest:
 *
 *   inbound-request  They contacted you and asked to be called. Strongest.
 *   express-written  They ticked a box or replied in writing agreeing to a call.
 *   express-oral     They told you on a call you may call back. Note who heard it.
 *   existing-client  They are a paying client; you are servicing their account.
 *   none             No record. Outbound AI calling is blocked.
 *   do-not-call      Permanent block. Never expires, never overridden.
 */

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { writeJson } from './io.mjs';

export const CONSENT_LEVELS = ['do-not-call', 'none', 'existing-client', 'express-oral', 'express-written', 'inbound-request'];

/** Consent for an unsolicited-call purpose goes stale; servicing an account does not. */
const EXPIRY_DAYS = { 'inbound-request': 30, 'express-written': 180, 'express-oral': 30, 'existing-client': null };

const digitsOnly = (phone) => String(phone || '').replace(/[^\d]/g, '').replace(/^1(?=\d{10}$)/, '');

export function loadLedger(path = './consent.json') {
  const full = resolve(path);
  if (!existsSync(full)) return { records: {}, path: full };
  try {
    const data = JSON.parse(readFileSync(full, 'utf8'));
    return { records: data.records || {}, path: full };
  } catch (err) {
    throw new Error(`Consent ledger at ${full} is unreadable (${err.message}). Refusing to call with a broken ledger.`);
  }
}

export function saveLedger(ledger) {
  writeJson(ledger.path, { updatedAt: new Date().toISOString(), records: ledger.records });
  return ledger.path;
}

/**
 * Record how you obtained permission. `source` is free text and should say
 * exactly what happened - "replied 'call me' to demo email 2026-08-10" - because
 * that sentence is your entire defence if anyone ever asks.
 */
export function grantConsent(ledger, { phone, level, source, business = '', by = '' }) {
  if (!CONSENT_LEVELS.includes(level)) {
    throw new Error(`Unknown consent level "${level}". Use one of: ${CONSENT_LEVELS.join(', ')}`);
  }
  if (!source) throw new Error('A consent record needs a source describing how permission was obtained.');
  const key = digitsOnly(phone);
  if (!key) throw new Error(`"${phone}" is not a usable phone number.`);

  const existing = ledger.records[key];
  if (existing?.level === 'do-not-call' && level !== 'do-not-call') {
    throw new Error(`${phone} is on the do-not-call list. This cannot be overridden.`);
  }

  ledger.records[key] = {
    phone,
    business,
    level,
    source,
    by,
    grantedAt: new Date().toISOString(),
    history: [...(existing?.history || []), ...(existing ? [{ level: existing.level, source: existing.source, at: existing.grantedAt }] : [])],
  };
  return ledger.records[key];
}

export function markDoNotCall(ledger, phone, reason = 'requested during call') {
  const key = digitsOnly(phone);
  ledger.records[key] = {
    ...(ledger.records[key] || { phone }),
    level: 'do-not-call',
    source: reason,
    grantedAt: new Date().toISOString(),
  };
  return ledger.records[key];
}

/**
 * The gate. Returns { allowed, level, reason }.
 * Anything other than allowed:true means do not dial.
 */
export function canCall(ledger, phone) {
  const key = digitsOnly(phone);
  if (!key) return { allowed: false, level: 'none', reason: 'no usable phone number' };

  const record = ledger.records[key];
  if (!record) return { allowed: false, level: 'none', reason: 'no consent on record' };
  if (record.level === 'do-not-call') return { allowed: false, level: 'do-not-call', reason: `do-not-call (${record.source})` };
  if (record.level === 'none') return { allowed: false, level: 'none', reason: 'consent explicitly absent' };

  const expiryDays = EXPIRY_DAYS[record.level];
  if (expiryDays) {
    const ageDays = (Date.now() - new Date(record.grantedAt).getTime()) / 864e5;
    if (ageDays > expiryDays) {
      return { allowed: false, level: record.level, reason: `consent is ${Math.floor(ageDays)} days old (expires after ${expiryDays})` };
    }
  }
  return { allowed: true, level: record.level, reason: record.source };
}

/** Quiet hours are local to the person being called, not to you. */
export function withinCallingHours(date = new Date(), { start = 8, end = 20 } = {}) {
  const hour = date.getHours();
  const day = date.getDay();
  if (day === 0) return { ok: false, reason: 'Sunday' };
  if (hour < start || hour >= end) return { ok: false, reason: `${hour}:00 is outside ${start}:00-${end}:00` };
  return { ok: true };
}
