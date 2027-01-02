import { believable } from '@/engine/insider-groups';
import fs from 'node:fs';
import path from 'node:path';
import type { InsiderBuy, MarketScan } from '@/engine/market-scan';
import type { StakeFile } from '@/engine/owners';
import type { RiskRecord } from '@/engine/risk-factors';

/** Who owns more than 5% and what changed in the risks, by ticker. The engine keeps both for the companies we follow and the largest others. */
export interface Deeper {
  owners: Record<string, StakeFile>;
  risks: Record<string, RiskRecord>;
}

const dir = path.join(process.cwd(), 'data');
const read = <T>(name: string, otherwise: T): T => {
  const file = path.join(dir, name);
  return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf-8')) as T) : otherwise;
};

let deeper: Deeper | null = null;
export const getDeeper = (): Deeper => (deeper ??= { owners: read('owners.json', {}), risks: read('risks.json', {}) });

let scan: MarketScan | null = null;
const getScan = (): MarketScan => {
  if (scan) return scan;
  const { days, buys } = read<MarketScan>('insider-buys.json', { days: [], buys: [] });
  return (scan = { days: [...days].sort(), buys: believable(buys) });
};
/** Insider purchases across all US-listed companies in the past two months, without the ones that cannot be right. */
export const getMarketBuys = (): InsiderBuy[] => getScan().buys;
/** The days of filings behind them, oldest first. */
export const getReadDays = (): string[] => getScan().days;
