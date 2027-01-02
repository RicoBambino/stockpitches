import { timingSafeEqual } from 'node:crypto';
import { loadReaders, type Reader } from '@/lib/readers';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

const UUID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const FILE = new RegExp(`^(${UUID})\\.(${UUID})\\.(ics|xml)$`);

export type PrivateFile = { kind: 'ics' | 'xml'; reader: Reader };

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * Calendar and reader apps cannot sign in, so the address itself is the key: the account id and a
 * random code the reader can replace at any time, which switches the old address off.
 */
export async function openPrivateFile(file: string): Promise<PrivateFile | null> {
  const parts = FILE.exec(file);
  const db = parts && createSupabaseAdminClient();
  if (!db) return null;
  const [, userId, key, kind] = parts;
  const [reader] = await loadReaders(db, 'id', [userId]);
  const saved = reader?.portfolio.feedKey;
  return saved && same(saved, key) ? { kind: kind as PrivateFile['kind'], reader } : null;
}
