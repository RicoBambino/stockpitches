import crypto from 'node:crypto';
import { PRO_LIMITS } from '@/lib/plans';

const KEY_PREFIX = 'sp_live_';
/** Enough to recognize a key in a list, far too little to guess it. */
const SHOWN_CHARS = KEY_PREFIX.length + 4;

export const API_DAILY_LIMIT = 1000;

export const hashApiKey = (key: string) => crypto.createHash('sha256').update(key).digest('hex');

/** The full key is returned once and never stored. */
export function generateApiKey(): { key: string; prefix: string; hash: string } {
  const key = `${KEY_PREFIX}${crypto.randomBytes(24).toString('base64url')}`;
  return { key, prefix: key.slice(0, SHOWN_CHARS), hash: hashApiKey(key) };
}

export function readBearerKey(header: string | null): string | null {
  const match = /^Bearer\s+(sp_live_[A-Za-z0-9_-]{16,80})\s*$/i.exec(header ?? '');
  return match ? match[1] : null;
}

export const canCreateKey = (activeKeys: number) => activeKeys < PRO_LIMITS.apiKeys;

export interface ApiKeyRow {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export const API_KEY_COLUMNS = 'id, name, prefix, created_at, last_used_at';

export const toApiKeyRow = (row: {
  id: string;
  name: string;
  prefix: string;
  created_at: string;
  last_used_at: string | null;
}): ApiKeyRow => ({
  id: row.id,
  name: row.name || 'API key',
  prefix: row.prefix,
  createdAt: row.created_at,
  lastUsedAt: row.last_used_at,
});

/** `{a: {b: 1}}` becomes a column named `a.b`. Lists are joined into one cell. */
function flatten(value: unknown, path: string, out: Record<string, unknown>): Record<string, unknown> {
  if (Array.isArray(value)) {
    out[path] = value.map((v) => (v && typeof v === 'object' ? Object.values(v).join(' ') : v)).join('; ');
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) flatten(v, path ? `${path}.${k}` : k, out);
  } else {
    out[path] = value;
  }
  return out;
}

/**
 * Spreadsheets run cells that start with these characters as formulas, and our text comes from
 * other people's feeds. A leading apostrophe makes them plain text. Real numbers are left alone.
 */
function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  const text = String(value);
  const safe = /^\s*[=+\-@\t\r＝＋－＠]/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(safe) || safe !== text ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(rows: object[]): string {
  const flat = rows.map((r) => flatten(r, '', {}));
  const columns = [...new Set(flat.flatMap((r) => Object.keys(r)))];
  const lines = [columns, ...flat.map((r) => columns.map((c) => r[c]))].map((cells) => cells.map(csvCell).join(','));
  return `${lines.join('\r\n')}\r\n`;
}
