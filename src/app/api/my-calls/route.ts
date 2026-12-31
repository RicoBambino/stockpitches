import { z } from 'zod';
import { scoreOwnCall } from '@/lib/own-calls';
import { PRO_LIMITS } from '@/lib/plans';
import { OwnCallSchema } from '@/lib/portfolio';
import { getLiveStore } from '@/lib/repository';
import { INDEX } from '@/lib/series';
import { fail, json, unexpected } from '../respond';

const BodySchema = z.object({ calls: z.array(OwnCallSchema).max(PRO_LIMITS.calls) });

/** Scores the reader's own calls by the authors' rules. Nothing is stored. */
export async function POST(req: Request) {
  try {
    const parsed = BodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail(400, 'We could not read those calls.');
    const { companies, dailyPrices } = getLiveStore();
    const benchmarks = new Map(companies.map((c) => [c.ticker, c.benchmarkTicker]));
    return json({ results: parsed.data.calls.map((c) => scoreOwnCall(c, benchmarks.get(c.ticker) ?? INDEX, dailyPrices)) });
  } catch (err) {
    return unexpected('my calls', err);
  }
}
