import { getAllAuthors, getAllPitches, getCallsForCompany, getLiveStore, getTrackRecord } from '@/lib/repository';
import type { SearchEntry } from '@/lib/search';

/** The whole index, small enough to search in the browser without a request per keystroke. */
export async function GET() {
  const written = new Set(getAllPitches().map((p) => p.companyId));
  const stocks = getLiveStore()
    .companies.filter((c) => written.has(c.id))
    .map((c): SearchEntry => {
      const calls = getCallsForCompany(c.id).length;
      return {
        kind: 'stock',
        href: `/stocks/${c.slug}`,
        code: c.ticker,
        name: c.name,
        note: `${c.sector}, ${calls ? `${calls} ${calls === 1 ? 'call' : 'calls'}` : 'mentioned'}`,
      };
    });
  const authors = getAllAuthors().map((a): SearchEntry => {
    const { scoredCalls } = getTrackRecord(a.id);
    return {
      kind: 'author',
      href: `/authors/${a.slug}`,
      name: a.firm,
      note: scoredCalls ? `${scoredCalls} scored ${scoredCalls === 1 ? 'call' : 'calls'}` : 'No scored calls yet',
    };
  });
  return Response.json([...stocks, ...authors], { headers: { 'Cache-Control': 'public, max-age=300, s-maxage=3600' } });
}
