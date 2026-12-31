import fs from 'node:fs';
import path from 'node:path';
import type { RecentSubmissions } from '@/engine/form4-ingestor';
import type { ListedRow } from '@/engine/listed';
import { fetchStakes, type StakeFile } from '@/engine/owners';
import { fetchRisks, type RiskRecord } from '@/engine/risk-factors';
import { secFetch } from '@/engine/sec-universe';
import type { Wider } from '@/engine/wider';
import { loadEngineStore, STORE_PATH } from '@/lib/repository';

/**
 * Two slower readings of the companies we keep: who owns more than 5%, and what changed in the risks
 * between the last two annual reports. Each run goes on with whatever has waited longest.
 */
const dir = path.dirname(STORE_PATH);
const AT_ONCE = 6;
const MINUTES = Number(process.env.DEEPER_MINUTES ?? 8);

type OwnersFile = Record<string, StakeFile & { readAt: string }>;
type RisksFile = Record<string, RiskRecord>;

const read = <T>(name: string, otherwise: T): T => {
  const file = path.join(dir, name);
  return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf-8')) as T) : otherwise;
};

/** One company a line keeps the history of the file readable and its changes small. */
function write(name: string, records: Record<string, unknown>) {
  const file = path.join(dir, name);
  const lines = Object.keys(records)
    .sort()
    .map((t) => `${JSON.stringify(t)}:${JSON.stringify(records[t])}`);
  fs.writeFileSync(`${file}.tmp`, `{\n${lines.join(',\n')}\n}\n`);
  fs.renameSync(`${file}.tmp`, file);
}

async function main() {
  const stopAt = Date.now() + MINUTES * 60_000;
  const owners = read<OwnersFile>('owners.json', {});
  const risks = read<RisksFile>('risks.json', {});
  const ciks = new Map(read<ListedRow[]>('listed.json', []).map(([ticker, , cik]) => [ticker, String(cik)]));
  const issuers = new Map<string, string>();
  for (const { ticker } of loadEngineStore().companies) {
    const cik = ciks.get(ticker) ?? ciks.get(ticker.replace('.', '-'));
    if (cik) issuers.set(ticker, cik);
  }
  for (const w of Object.values(read<Wider>('wider.json', {}))) if (!issuers.has(w.ticker)) issuers.set(w.ticker, w.cik);
  const queue = [...issuers].sort(([a], [b]) => (owners[a]?.readAt ?? '').localeCompare(owners[b]?.readAt ?? ''));

  let done = 0;
  const failed: string[] = [];
  const save = () => {
    write('owners.json', owners);
    write('risks.json', risks);
  };
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      while (queue.length && Date.now() < stopAt) {
        const [ticker, cik] = queue.shift()!;
        const res = await secFetch(`https://data.sec.gov/submissions/CIK${cik.padStart(10, '0')}.json`).catch(() => null);
        const recent = res?.ok ? ((await res.json().catch(() => null)) as { filings?: { recent?: RecentSubmissions } } | null)?.filings?.recent : undefined;
        if (!recent) {
          failed.push(ticker);
          continue;
        }
        const [stakes, risk] = await Promise.all([
          fetchStakes(cik, recent, owners[ticker]).catch(() => null),
          fetchRisks(cik, recent, risks[ticker]).catch(() => undefined),
        ]);
        if (stakes) owners[ticker] = { ...stakes, readAt: new Date().toISOString() };
        if (risk) risks[ticker] = risk;
        if (!stakes || risk === undefined) failed.push(ticker);
        done += 1;
        if (done % 50 === 0) {
          save();
          console.log(`${done} read, ${queue.length} to go`);
        }
      }
    })
  );
  save();
  console.log(`Read ${done} companies, ${queue.length} left for the next run.`);
  if (failed.length) console.log(`Not everything could be opened for ${failed.join(', ')}; the next run tries again.`);
}

if (process.argv[1]?.endsWith('deeper-run.ts')) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
