/** Shared file, CSV and CLI-argument helpers. */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const [flag, inlineValue] = token.slice(2).split('=');
      const next = argv[i + 1];
      if (inlineValue !== undefined) args[flag] = inlineValue;
      else if (next && !next.startsWith('--')) { args[flag] = next; i++; }
      else args[flag] = true;
    } else {
      args._.push(token);
    }
  }
  return args;
}

export function writeFile(path, contents) {
  const full = resolve(path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, contents, 'utf8');
  return full;
}

export function readJson(path) {
  return JSON.parse(readFileSync(resolve(path), 'utf8'));
}

export function writeJson(path, data) {
  return writeFile(path, `${JSON.stringify(data, null, 2)}\n`);
}

const CSV_COLUMNS = ['name', 'niche', 'phone', 'email', 'address', 'city', 'state', 'postcode', 'hours', 'social', 'verified', 'verifiedNote', 'score', 'osmUrl', 'mapsUrl'];

function csvCell(value) {
  const text = value === undefined || value === null ? '' : String(value);
  // Guard against spreadsheet formula injection from user-controlled OSM text.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(rows, columns = CSV_COLUMNS) {
  const lines = [columns.join(',')];
  for (const row of rows) lines.push(columns.map((col) => csvCell(row[col])).join(','));
  return `${lines.join('\n')}\n`;
}

export function slugify(text) {
  return String(text)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 60) || 'business';
}

/** Minimal colour helpers for terminal output. */
export const c = {
  bold: (s) => `\x1b[1m${s}\x1b[0m`,
  dim: (s) => `\x1b[2m${s}\x1b[0m`,
  green: (s) => `\x1b[32m${s}\x1b[0m`,
  yellow: (s) => `\x1b[33m${s}\x1b[0m`,
  red: (s) => `\x1b[31m${s}\x1b[0m`,
  cyan: (s) => `\x1b[36m${s}\x1b[0m`,
};
