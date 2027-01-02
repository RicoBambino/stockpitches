import { getCalls } from '@/lib/repository';
import { listResponse } from '../access';
import { callOut, callRow } from '../serialize';

/** Filters: ticker, author (slug), direction, status, since (YYYY-MM-DD). */
export async function GET(req: Request) {
  return listResponse(
    req,
    'calls',
    (params) => {
      const ticker = params.get('ticker')?.toUpperCase();
      const author = params.get('author');
      const direction = params.get('direction');
      const status = params.get('status');
      const since = params.get('since');
      return getCalls()
        .filter(
          (c) =>
            (!ticker || c.ticker === ticker) &&
            (!author || c.authorSlug === author) &&
            (!direction || c.direction === direction) &&
            (!status || c.status === status) &&
            (!since || c.publishedAt >= since)
        )
        .map(callOut);
    },
    { csvRows: (calls) => calls.map(callRow) }
  );
}
