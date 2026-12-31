import { cacheLife } from 'next/cache';
import type { RecentSubmissions } from '@/engine/form4-ingestor';
import { fetchStakes, type StakeFile } from '@/engine/owners';
import { fetchRisks, type RiskRecord } from '@/engine/risk-factors';
import { secFetch, type SecIssuer } from '@/engine/sec-universe';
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

async function filingsOf(cik: string): Promise<RecentSubmissions> {
  const res = await secFetch(`https://data.sec.gov/submissions/CIK${cik.padStart(10, '0')}.json`);
  if (!res.ok) throw new Error(`No list of filings for ${cik}`);
  return ((await res.json()) as { filings?: { recent?: RecentSubmissions } }).filings?.recent ?? {};
}

/** The latest filings of holders above 5%, for a company the engine does not read ahead of time. */
export async function readOwners(cik: string): Promise<StakeFile> {
  'use cache';
  cacheLife('days');
  let failed = false;
  const file = await fetchStakes(cik, await filingsOf(cik), undefined, 16, () => {
    failed = true;
  });
  if (failed) throw new Error(`Not every holder of ${cik} could be read`);
  return file;
}

/** Two whole annual reports, so this takes a few seconds the first time and is then kept for weeks. */
export async function readRisks(cik: string): Promise<RiskRecord | null> {
  'use cache';
  cacheLife('weeks');
  const record = await fetchRisks(cik, await filingsOf(cik));
  if (record === undefined) throw new Error(`The annual reports of ${cik} could not be opened`);
  return record;
}
