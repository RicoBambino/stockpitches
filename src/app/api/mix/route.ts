import { z } from 'zod';
import { getServerEntitlement } from '@/lib/auth';
import { PRO_LIMITS } from '@/lib/plans';
import { mixSeries } from '@/lib/series';
import { fail, json, unexpected } from '../respond';

const MixSchema = z.object({
  holdings: z
    .array(z.object({ ticker: z.string().max(12), weight: z.number().positive().max(1e12) }))
    .min(1)
    .max(PRO_LIMITS.positions),
});

/** How today's mix would have done over the past year. The browser sends proportions, never amounts. */
export async function POST(req: Request) {
  try {
    const parsed = MixSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail(400, 'We could not read that list.');
    const { isPro } = await getServerEntitlement();
    if (!isPro) return fail(402, 'This part of the checkup comes with Pro.', { upgradeUrl: '/pricing' });
    return json({ result: mixSeries(parsed.data.holdings) });
  } catch (err) {
    return unexpected('mix', err);
  }
}
