import { searchListed } from '@/lib/outside';
import type { SearchEntry } from '@/lib/search';

/** US-listed companies nobody has pitched. Asked for only when the main index has little to offer. */
export async function GET(req: Request) {
  const query = (new URL(req.url).searchParams.get('q') ?? '').slice(0, 60);
  const entries = searchListed(query).map(
    ({ ticker, name }): SearchEntry => ({ kind: 'stock', href: `/stocks/${ticker.toLowerCase()}`, code: ticker, name, note: 'From its SEC filings' })
  );
  return Response.json(entries, { headers: { 'Cache-Control': 'public, max-age=3600, s-maxage=86400' } });
}
