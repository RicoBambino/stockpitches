import { callIdOf } from '@/lib/inbox';
import { publicFeed } from '@/lib/public-feeds';
import { getAllAuthors, getAuthorBySlug, getCallsForAuthor } from '@/lib/repository';

export function generateStaticParams() {
  return getAllAuthors().map((a) => ({ slug: a.slug }));
}

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const author = getAuthorBySlug((await params).slug);
  if (!author) return new Response('Not found', { status: 404 });
  const calls = new Set(getCallsForAuthor(author.id).map((c) => c.id));
  return publicFeed({
    title: `${author.firm} on StockPitches`,
    description: `Every call by ${author.firm}, and what happened after.`,
    path: `/authors/${author.slug}`,
    self: `/authors/${author.slug}/feed.xml`,
    keep: (e) => calls.has(callIdOf(e.id)),
  });
}
