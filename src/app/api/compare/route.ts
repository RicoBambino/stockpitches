import { MAX_COMPARED } from '@/lib/compare';
import { getCompanyBySlugOrTicker } from '@/lib/repository';
import { compareSeries, SERIES_RANGES, type SeriesRange } from '@/lib/series';
import { fail } from '../respond';

/** Percent change for up to four stocks and the S&P 500 from a shared first day. */
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const range = params.get('range') ?? '1y';
  const companies = (params.get('stocks') ?? '')
    .split(',')
    .slice(0, MAX_COMPARED)
    .map((t) => (/^[A-Za-z0-9.-]{1,60}$/.test(t) ? getCompanyBySlugOrTicker(t) : null))
    .filter((c) => c !== null);
  if (!companies.length || !Object.hasOwn(SERIES_RANGES, range)) return fail(400, 'Choose at least one stock we cover.');
  return Response.json(compareSeries([...new Set(companies.map((c) => c.ticker))], range as SeriesRange), {
    headers: { 'Cache-Control': 'public, max-age=300, s-maxage=3600' },
  });
}
