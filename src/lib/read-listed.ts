import { cacheLife } from 'next/cache';
import type { SecIssuer } from '@/engine/sec-universe';
import { readWider, type WiderRecord } from '@/engine/wider';

/** Enough of the past year to be useful without keeping a reader waiting. */
const FILINGS_TO_OPEN = 10;

/** Throws when the SEC does not answer, so that a bad minute is never kept as the answer. */
export async function readListed(issuer: SecIssuer): Promise<WiderRecord> {
  'use cache';
  cacheLife('hours');
  let failed = false;
  const record = await readWider(issuer, undefined, FILINGS_TO_OPEN, () => {
    failed = true;
  });
  if (!record || failed) throw new Error(`No answer from the SEC for ${issuer.ticker}`);
  return record;
}
