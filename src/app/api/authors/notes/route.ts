import { revalidateTag } from 'next/cache';
import { NOTE_LIMIT, NoteSchema, possibleExit, RemoveSchema } from '@/lib/author-desk';
import { VOICE_TAG } from '@/lib/author-voice';
import type { AdminDb } from '@/lib/billing';
import { getCallById, getSaid } from '@/lib/repository';
import type { Call } from '@/lib/types';
import { fail, json, unexpected } from '../../respond';
import { authorSession } from '../access';

/** Otherwise removing a hidden note and writing it again would bring it back. */
async function isHidden(db: AdminDb, call: Call, kind: string, claimId: string): Promise<boolean> {
  const { data, error } = await db
    .from('author_notes')
    .select('hidden_at')
    .match({ author_slug: call.authorSlug, call_id: call.id, kind, claim_id: claimId })
    .maybeSingle();
  if (error) throw new Error(error.message);
  return Boolean(data?.hidden_at);
}

const staysHidden = () => fail(409, 'We took this note off the page, so it cannot be changed here. Please write to us about it.');
const notYours = () => fail(403, 'Only the author of a call can add to it.');

async function ownsCall(db: AdminDb, userId: string, call: Call): Promise<boolean> {
  const { data, error } = await db
    .from('author_owners')
    .select('id')
    .eq('author_slug', call.authorSlug)
    .eq('user_id', userId)
    .not('verified_at', 'is', null)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data !== null;
}

export async function PUT(req: Request) {
  try {
    const session = await authorSession();
    if ('stop' in session) return session.stop;
    const { db, userId } = session;
    const parsed = NoteSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail(400, `Write something first, and keep it under ${NOTE_LIMIT} characters.`);
    const note = parsed.data;
    const call = getCallById(note.callId);
    if (!call || !(await ownsCall(db, userId, call))) return notYours();
    if (note.kind === 'claim' && !getSaid(call).some((c) => c.id === note.claimId)) {
      return fail(400, 'That claim is no longer on the call. Reload the page and try again.');
    }
    const claimId = note.kind === 'claim' ? note.claimId : '';
    if (await isHidden(db, call, note.kind, claimId)) return staysHidden();
    const now = new Date().toISOString();
    if (note.kind === 'exit' && !possibleExit(note.soldOn, call.publishedAt, now.slice(0, 10))) {
      return fail(400, 'Pick a day between the post and today.');
    }
    const { error } = await db.from('author_notes').upsert(
      {
        author_slug: call.authorSlug,
        call_id: call.id,
        kind: note.kind,
        claim_id: claimId,
        body: note.body,
        verdict: note.kind === 'claim' ? note.verdict : null,
        sold_on: note.kind === 'exit' ? note.soldOn : null,
        written_by: userId,
        updated_at: now,
      },
      { onConflict: 'author_slug,call_id,kind,claim_id' }
    );
    if (error) throw new Error(error.message);
    revalidateTag(VOICE_TAG, { expire: 0 });
    return json({ saved: true, toldOn: now });
  } catch (err) {
    return unexpected('author notes', err);
  }
}

export async function DELETE(req: Request) {
  try {
    const session = await authorSession();
    if ('stop' in session) return session.stop;
    const { db, userId } = session;
    const parsed = RemoveSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail(400, 'We could not tell which note to remove.');
    const { callId, kind, claimId } = parsed.data;
    const call = getCallById(callId);
    if (!call || !(await ownsCall(db, userId, call))) return notYours();
    if (await isHidden(db, call, kind, claimId)) return staysHidden();
    const { error } = await db
      .from('author_notes')
      .delete()
      .match({ author_slug: call.authorSlug, call_id: callId, kind, claim_id: claimId });
    if (error) throw new Error(error.message);
    revalidateTag(VOICE_TAG, { expire: 0 });
    return json({ saved: false });
  } catch (err) {
    return unexpected('author notes', err);
  }
}
