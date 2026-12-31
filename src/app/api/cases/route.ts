import { claimsOf } from '@/engine/case';
import type { ClaimStatus } from '@/lib/types';
import { getCallById, getLiveStore } from '@/lib/repository';
import { getServerEntitlement } from '@/lib/auth';
import { json } from '../respond';

export interface CaseCard {
  callId: string;
  ticker: string;
  companyName: string;
  authorFirm: string;
  direction: 'long' | 'short';
  alphaPct: number | null;
  claims: { id: string; statement: string; status: ClaimStatus; evidence: string | null; isAuthors: boolean }[];
}

const MOST = 100;

/** How the claims behind a call stand now. What the author said is public. The figures behind our own checks are part of Pro. */
export async function GET(req: Request) {
  const ids = (new URL(req.url).searchParams.get('ids') ?? '').split(',').slice(0, MOST);
  const { claims } = getLiveStore();
  const { isPro } = await getServerEntitlement();
  const cards = ids.flatMap((id): CaseCard[] => {
    const call = getCallById(id);
    return call
      ? [
          {
            callId: call.id,
            ticker: call.ticker,
            companyName: call.companyName,
            authorFirm: call.authorFirm,
            direction: call.direction,
            alphaPct: call.alphaPct,
            claims: claimsOf(call, claims).map((c) => ({
              id: c.id,
              statement: c.statement,
              status: c.status,
              evidence: isPro || c.origin === 'author' ? c.latestEvidenceSummary : null,
              isAuthors: c.origin === 'author',
            })),
          },
        ]
      : [];
  });
  return json(cards);
}
