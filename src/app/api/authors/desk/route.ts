import { revalidateTag } from 'next/cache';
import { connection } from 'next/server';
import { z } from 'zod';
import { PUBLIC_RESEARCH_FEEDS } from '@/engine/sources';
import { EDITOR_EMAIL, MAX_OPEN_CLAIMS, newProofCode, type DeskPublication } from '@/lib/author-desk';
import { NOTE_COLUMNS, toNote, VOICE_TAG, type NoteRow } from '@/lib/author-voice';
import type { AdminDb } from '@/lib/billing';
import { feedHasCode } from '@/lib/feed-proof';
import { getAuthorBySlug, getCallsForAuthor, getSaid } from '@/lib/repository';
import { fail, json, unexpected } from '../../respond';
import { authorSession } from '../access';

const SlugSchema = z.object({ slug: z.string().min(1).max(100) });
const readSlug = async (req: Request) => SlugSchema.safeParse(await req.json().catch(() => null)).data?.slug ?? null;
const feedOf = (slug: string) => PUBLIC_RESEARCH_FEEDS.find((f) => f.authorSlug === slug);
const taken = () =>
  fail(409, `Someone already looks after this publication here. If that should be you, write to ${EDITOR_EMAIL}.`);

interface OwnerRow {
  author_slug: string;
  proof_code: string;
  verified_at: string | null;
}

async function publications(db: AdminDb, userId: string): Promise<DeskPublication[]> {
  const { data, error } = await db
    .from('author_owners')
    .select('author_slug, proof_code, verified_at')
    .eq('user_id', userId)
    .order('created_at')
    .returns<OwnerRow[]>();
  if (error) throw new Error(error.message);
  const mine = data.filter((o) => o.verified_at).map((o) => o.author_slug);
  const notes = mine.length
    ? await db
        .from('author_notes')
        .select(`author_slug, ${NOTE_COLUMNS}`)
        .in('author_slug', mine)
        .returns<(NoteRow & { author_slug: string })[]>()
    : { data: [], error: null };
  if (notes.error) throw new Error(notes.error.message);
  // The ones that are ready to use come first.
  const ordered = [...data].sort((x, y) => Number(y.verified_at !== null) - Number(x.verified_at !== null));
  return ordered.flatMap((o): DeskPublication[] => {
    const author = getAuthorBySlug(o.author_slug);
    const feed = feedOf(o.author_slug);
    if (!author || !feed) return [];
    const verified = o.verified_at !== null;
    return [
      {
        slug: author.slug,
        firm: author.firm,
        code: o.proof_code,
        feedHost: new URL(feed.rssUrl).hostname,
        verified,
        calls: verified
          ? getCallsForAuthor(author.id).map((c) => ({
              id: c.id,
              ticker: c.ticker,
              companyName: c.companyName,
              direction: c.direction,
              publishedAt: c.publishedAt,
              headline: c.headline,
              claims: getSaid(c).map((s) => ({ id: s.id, statement: s.statement })),
            }))
          : [],
        notes: notes.data!.filter((n) => n.author_slug === o.author_slug).map(toNote),
      },
    ];
  });
}

const answer = async (db: AdminDb, userId: string) => json({ publications: await publications(db, userId) });

export async function GET() {
  await connection();
  try {
    const session = await authorSession();
    return 'stop' in session ? session.stop : await answer(session.db, session.userId);
  } catch (err) {
    return unexpected('author desk', err);
  }
}

/** Hands out a code. Asking twice gives the same one. */
export async function POST(req: Request) {
  try {
    const session = await authorSession();
    if ('stop' in session) return session.stop;
    const { db, userId } = session;
    const slug = await readSlug(req);
    if (!slug || !feedOf(slug) || !getAuthorBySlug(slug)) return fail(400, 'Pick your publication from the list.');
    const { data, error } = await db
      .from('author_owners')
      .select('author_slug, user_id, verified_at')
      .or(`user_id.eq.${userId},and(author_slug.eq.${slug},verified_at.not.is.null)`);
    if (error) throw new Error(error.message);
    if (data.some((o) => o.author_slug === slug && o.verified_at && o.user_id !== userId)) return taken();
    const mine = data.filter((o) => o.user_id === userId);
    if (!mine.some((o) => o.author_slug === slug)) {
      if (mine.filter((o) => !o.verified_at).length >= MAX_OPEN_CLAIMS) {
        return fail(409, `You have ${MAX_OPEN_CLAIMS} publications waiting already. Finish or drop one first.`);
      }
      const added = await db
        .from('author_owners')
        .upsert(
          { author_slug: slug, user_id: userId, proof_code: newProofCode() },
          { onConflict: 'author_slug,user_id', ignoreDuplicates: true }
        );
      if (added.error) throw new Error(added.error.message);
    }
    return await answer(db, userId);
  } catch (err) {
    return unexpected('author desk', err);
  }
}

/** One look at a feed every ten seconds for each reader is plenty, and kinder to the author's host. */
const lastLook = new Map<string, number>();
const PAUSE_MS = 10_000;

export async function PUT(req: Request) {
  try {
    const session = await authorSession();
    if ('stop' in session) return session.stop;
    const { db, userId } = session;
    const slug = await readSlug(req);
    const feed = slug ? feedOf(slug) : undefined;
    if (!slug || !feed) return fail(400, 'Pick your publication from the list.');
    const own = await db
      .from('author_owners')
      .select('id, proof_code, verified_at')
      .eq('author_slug', slug)
      .eq('user_id', userId)
      .maybeSingle<{ id: string; proof_code: string; verified_at: string | null }>();
    if (own.error) throw new Error(own.error.message);
    if (!own.data) return fail(404, 'Get a code for this publication first.');
    if (own.data.verified_at) return await answer(db, userId);

    const now = Date.now();
    if (now - (lastLook.get(userId) ?? 0) < PAUSE_MS) return fail(429, 'We looked a moment ago. Give it a few more seconds.');
    if (lastLook.size > 1000) lastLook.clear();
    lastLook.set(userId, now);

    const outcome = await feedHasCode(feed.rssUrl, own.data.proof_code);
    if (outcome === 'no_answer') {
      return fail(
        502,
        `Your site did not answer us just now. Try again in a minute, or write to ${EDITOR_EMAIL} and we do it by hand.`
      );
    }
    if (outcome === 'missing') {
      return fail(
        422,
        'We cannot see the code in your feed yet. Some hosts take up to an hour to show a change, so try again a little later.'
      );
    }
    const { error } = await db
      .from('author_owners')
      .update({ verified_at: new Date(now).toISOString(), proof_url: feed.rssUrl })
      .eq('id', own.data.id);
    // Two people cannot hold one publication, and the database has the last word on that.
    if (error?.code === '23505') return taken();
    if (error) throw new Error(error.message);
    revalidateTag(VOICE_TAG, { expire: 0 });
    return await answer(db, userId);
  } catch (err) {
    return unexpected('author desk', err);
  }
}

/** Lets go of a publication. What they wrote goes with it. */
export async function DELETE(req: Request) {
  try {
    const session = await authorSession();
    if ('stop' in session) return session.stop;
    const { db, userId } = session;
    const slug = await readSlug(req);
    if (!slug) return fail(400, 'We could not tell which publication you mean.');
    const gone = await db.from('author_notes').delete().eq('author_slug', slug).eq('written_by', userId);
    if (gone.error) throw new Error(gone.error.message);
    const { error } = await db.from('author_owners').delete().eq('author_slug', slug).eq('user_id', userId);
    if (error) throw new Error(error.message);
    revalidateTag(VOICE_TAG, { expire: 0 });
    return await answer(db, userId);
  } catch (err) {
    return unexpected('author desk', err);
  }
}
