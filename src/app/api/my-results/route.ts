import { z } from 'zod';
import { PRO_LIMITS } from '@/lib/plans';
import { getLiveStore } from '@/lib/repository';
import { HoldingSchema, measureHoldings } from '@/lib/results';
import { INDEX } from '@/lib/series';
import { fail, json, unexpected } from '../respond';

const BodySchema = z.object({ holdings: z.array(HoldingSchema).min(1).max(PRO_LIMITS.positions) });

/** The reader's holdings against the index on the same days. Nothing is stored, and amounts are never sent. */
export async function POST(req: Request) {
  try {
    const parsed = BodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail(400, 'We could not read those holdings.');
    return json(measureHoldings(parsed.data.holdings, getLiveStore().dailyPrices, INDEX));
  } catch (err) {
    return unexpected('my results', err);
  }
}
