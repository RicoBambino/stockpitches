import type { CoverageCard } from '@/lib/portfolio';
import { openMany, outsideCard } from '@/lib/outside';
import { fail, unexpected } from '../respond';

const MAX_TICKERS = 200;

export interface StocksAnswer {
  cards: CoverageCard[];
  /** Listed, but still being read. Worth asking again. */
  waiting: string[];
}

/** Cards for stocks nobody has pitched, read from SEC filings. Unknown tickers are simply left out. */
export async function GET(req: Request) {
  const tickers = (new URL(req.url).searchParams.get('tickers') ?? '').toUpperCase().split(',').filter((t) => /^[A-Z0-9.-]{1,10}$/.test(t));
  if (!tickers.length || tickers.length > MAX_TICKERS) return fail(400, 'Name between 1 and 200 stocks.');
  try {
    const { stocks, waiting } = await openMany(tickers);
    const answer: StocksAnswer = { cards: [...stocks].map(([ticker, s]) => outsideCard(s, ticker)), waiting };
    return Response.json(answer, { headers: { 'Cache-Control': waiting.length ? 'no-store' : 'public, max-age=300, s-maxage=3600' } });
  } catch (err) {
    return unexpected('stocks', err);
  }
}
