/** A pragmatic subset of the OSM opening_hours syntax - enough for shop hours. */

export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const DAY_SCHEMA = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const DAY_INDEX = { mo: 0, tu: 1, we: 2, th: 3, fr: 4, sa: 5, su: 6 };

/**
 * Returns { days: [[["09:00","17:00"], ...], x7], raw, parsed }.
 * `days[i]` is an empty array when closed. `parsed: false` means we could not
 * make sense of the string and callers should fall back to showing `raw`.
 */
export function parseOpeningHours(spec) {
  if (!spec || typeof spec !== 'string') return { days: null, raw: '', parsed: false };
  const raw = spec.trim();
  if (/^24\/7$/.test(raw)) {
    return { days: Array.from({ length: 7 }, () => [['00:00', '24:00']]), raw, parsed: true };
  }

  const days = Array.from({ length: 7 }, () => []);
  let matchedAnything = false;

  for (const rule of raw.split(';')) {
    const match = rule.trim().match(/^([A-Za-z]{2}(?:-[A-Za-z]{2})?(?:,\s*[A-Za-z]{2}(?:-[A-Za-z]{2})?)*)\s+(.+)$/);
    if (!match) continue;
    const [, dayPart, timePart] = match;

    const indexes = [];
    for (const chunk of dayPart.split(',')) {
      const [from, to] = chunk.trim().split('-').map((d) => DAY_INDEX[d.slice(0, 2).toLowerCase()]);
      if (from === undefined) continue;
      if (to === undefined) { indexes.push(from); continue; }
      for (let i = from; ; i = (i + 1) % 7) {
        indexes.push(i);
        if (i === to) break;
      }
    }
    if (!indexes.length) continue;

    if (/^(off|closed)$/i.test(timePart.trim())) {
      for (const i of indexes) days[i] = [];
      matchedAnything = true;
      continue;
    }

    const ranges = [];
    for (const slot of timePart.split(',')) {
      const t = slot.trim().match(/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/);
      if (t) ranges.push([`${t[1].padStart(2, '0')}:${t[2]}`, `${t[3].padStart(2, '0')}:${t[4]}`]);
    }
    if (ranges.length) {
      for (const i of indexes) days[i] = ranges;
      matchedAnything = true;
    }
  }

  return matchedAnything ? { days, raw, parsed: true } : { days: null, raw, parsed: false };
}

export function formatTime(hhmm, use12Hour) {
  const [h, m] = hhmm.split(':').map(Number);
  if (!use12Hour) return hhmm;
  if (h === 0 && m === 0) return '12:00 AM';
  if (h === 24) return '12:00 AM';
  const period = h >= 12 ? 'PM' : 'AM';
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${String(m).padStart(2, '0')} ${period}`;
}

export function formatRanges(ranges, use12Hour) {
  if (!ranges || !ranges.length) return 'Closed';
  if (ranges.length === 1 && ranges[0][0] === '00:00' && ranges[0][1] === '24:00') return 'Open 24 hours';
  return ranges.map(([a, b]) => `${formatTime(a, use12Hour)} - ${formatTime(b, use12Hour)}`).join(', ');
}

/** schema.org openingHoursSpecification entries for the JSON-LD block. */
export function toSchemaHours(parsed) {
  if (!parsed?.parsed || !parsed.days) return [];
  return parsed.days.flatMap((ranges, i) =>
    ranges.map(([opens, closes]) => ({
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: `https://schema.org/${DAY_SCHEMA[i]}`,
      opens,
      closes: closes === '24:00' ? '23:59' : closes,
    })));
}
