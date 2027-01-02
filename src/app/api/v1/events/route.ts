import { getEvents } from '@/lib/repository';
import { listResponse } from '../access';
import { eventOut } from '../serialize';

/** Filters: ticker, type, since (YYYY-MM-DD). */
export async function GET(req: Request) {
  return listResponse(req, 'events', (params) => {
    const ticker = params.get('ticker')?.toUpperCase();
    const type = params.get('type');
    const since = params.get('since');
    return getEvents()
      .filter((e) => (!ticker || e.ticker === ticker) && (!type || e.type === type) && (!since || e.date >= since))
      .map(eventOut);
  });
}
