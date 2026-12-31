import { cacheLife, cacheTag } from 'next/cache';
import { SILENT, type AuthorNote, type AuthorVoice } from '@/lib/author-desk';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

export const VOICE_TAG = 'author-voice';
export const NOTE_COLUMNS = 'call_id, kind, claim_id, body, verdict, sold_on, updated_at, hidden_at';

export interface NoteRow {
  call_id: string;
  kind: AuthorNote['kind'];
  claim_id: string;
  body: string;
  verdict: AuthorNote['verdict'];
  sold_on: string | null;
  updated_at: string;
  hidden_at: string | null;
}

export const toNote = (r: NoteRow): AuthorNote => ({
  callId: r.call_id,
  kind: r.kind,
  claimId: r.claim_id,
  body: r.body,
  verdict: r.verdict,
  soldOn: r.sold_on,
  toldOn: r.updated_at,
  ...(r.hidden_at && { hidden: true }),
});

/** What an author has added in their own words. Without a database, or without an account, nothing. */
export async function getAuthorVoice(slug: string): Promise<AuthorVoice> {
  return createSupabaseAdminClient() ? readVoice(slug) : SILENT;
}

async function readVoice(slug: string): Promise<AuthorVoice> {
  'use cache';
  cacheLife({ stale: 300, revalidate: 900, expire: 86_400 });
  cacheTag(VOICE_TAG);
  const db = createSupabaseAdminClient();
  if (!db) return SILENT;
  const [owner, notes] = await Promise.all([
    db.from('author_owners').select('id').eq('author_slug', slug).not('verified_at', 'is', null).maybeSingle(),
    db.from('author_notes').select(NOTE_COLUMNS).eq('author_slug', slug).is('hidden_at', null).returns<NoteRow[]>(),
  ]);
  // The page is complete without this, so a bad minute costs the author's words and nothing else.
  if (owner.error || notes.error) {
    console.error('[author voice]', (owner.error ?? notes.error)!.message);
    return SILENT;
  }
  return owner.data ? { verified: true, notes: notes.data.map(toNote) } : SILENT;
}
