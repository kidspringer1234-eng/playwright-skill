'use strict';

/**
 * A pragmatic reader for the subset of OSM `opening_hours` syntax that real
 * small-business records actually use. Anything exotic falls through to the raw
 * string so the generated site never shows a wrong schedule.
 */

const DAY_NAMES = {
  Mo: 'Mon',
  Tu: 'Tue',
  We: 'Wed',
  Th: 'Thu',
  Fr: 'Fri',
  Sa: 'Sat',
  Su: 'Sun',
  PH: 'Public holidays',
};

function to12Hour(hhmm) {
  const match = hhmm.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return hhmm;
  const hour = Number(match[1]);
  const minute = match[2];
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const display = hour % 12 === 0 ? 12 : hour % 12;
  return minute === '00'
    ? `${display} ${suffix}`
    : `${display}:${minute} ${suffix}`;
}

function expandDays(token) {
  return token
    .split(',')
    .map((part) => {
      const range = part.split('-');
      const names = range.map((d) => DAY_NAMES[d] || d);
      return names.join(' – ');
    })
    .join(', ');
}

/**
 * @returns {{rows: Array<{days: string, time: string}>, raw: string, parsed: boolean}}
 */
function parseOpeningHours(raw) {
  if (!raw || typeof raw !== 'string') {
    return { rows: [], raw: '', parsed: false };
  }

  const value = raw.trim();
  if (value === '24/7') {
    return {
      rows: [{ days: 'Every day', time: 'Open 24 hours' }],
      raw: value,
      parsed: true,
    };
  }

  const rows = [];
  for (const rule of value.split(';')) {
    const text = rule.trim();
    if (!text) continue;

    const match = text.match(
      /^((?:Mo|Tu|We|Th|Fr|Sa|Su|PH)(?:[-,](?:Mo|Tu|We|Th|Fr|Sa|Su|PH))*)?\s*(.*)$/,
    );
    if (!match) return { rows: [], raw: value, parsed: false };

    const [, dayToken, rest] = match;
    const days = dayToken ? expandDays(dayToken) : 'Every day';
    const body = (rest || '').trim();

    if (/^(off|closed)$/i.test(body)) {
      rows.push({ days, time: 'Closed' });
      continue;
    }

    const SPAN = /\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}/g;
    const spans = body.match(SPAN);
    if (!spans) return { rows: [], raw: value, parsed: false };

    // Anything left over after removing the time spans is syntax we do not
    // understand ("open by appointment", "PH off"). Showing a partial schedule
    // on a real business's site is worse than showing the raw string.
    if (body.replace(SPAN, '').replace(/[,\s]/g, '')) {
      return { rows: [], raw: value, parsed: false };
    }

    const time = spans
      .map((span) => {
        const [open, close] = span.split('-').map((s) => s.trim());
        return `${to12Hour(open)} – ${to12Hour(close)}`;
      })
      .join(', ');

    rows.push({ days, time });
  }

  return rows.length
    ? { rows, raw: value, parsed: true }
    : { rows: [], raw: value, parsed: false };
}

module.exports = { parseOpeningHours, to12Hour };
