import fs from 'node:fs';
import path from 'node:path';
import { fetchListed, toIssuer, type ListedRow } from '@/engine/listed';
import { chooseWider, readWider, type Wider } from '@/engine/wider';
import { loadEngineStore, STORE_PATH } from '@/lib/repository';

/**
 * Keeps the filings of companies nobody has pitched. Runs after the engine, in its own step, so a slow
 * day at EDGAR can never hold up prices and calls. Each run stops after a while and the next one goes on
 * with whatever has waited longest.
 */
const dir = path.dirname(STORE_PATH);
const WIDER_PATH = path.join(dir, 'wider.json');
const LISTED_PATH = path.join(dir, 'listed.json');
const AT_ONCE = 6;
const MINUTES = Number(process.env.WIDER_MINUTES ?? 12);

const read = <T>(file: string, otherwise: T): T => (fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf-8')) as T) : otherwise);

/** One record a line keeps the history of the file readable and its changes small. */
function write(file: string, text: string) {
  fs.writeFileSync(`${file}.tmp`, text);
  fs.renameSync(`${file}.tmp`, file);
}
const writeWider = (wider: Wider) =>
  write(
    WIDER_PATH,
    `{\n${Object.keys(wider)
      .sort()
      .map((t) => `${JSON.stringify(t)}:${JSON.stringify(wider[t])}`)
      .join(',\n')}\n}\n`
  );

async function main() {
  const stopAt = Date.now() + MINUTES * 60_000;
  const listed = await fetchListed().catch((err) => {
    console.log(`Kept the stored list of tickers: ${err.message}`);
    return read<ListedRow[]>(LISTED_PATH, []);
  });
  if (listed.length < 3000) throw new Error(`Only ${listed.length} listed companies, which cannot be right`);
  write(LISTED_PATH, `[\n${listed.map((r) => JSON.stringify(r)).join(',\n')}\n]\n`);

  const covered = new Set(loadEngineStore().companies.map((c) => c.ticker));
  const before = read<Wider>(WIDER_PATH, {});
  const issuers = chooseWider(listed.map(toIssuer), covered);
  const wanted = new Set(issuers.map((i) => i.ticker));
  // A company that slips out of the largest stays, so nobody loses a page they rely on.
  const wider: Wider = Object.fromEntries(Object.entries(before).filter(([t]) => !covered.has(t)));
  const queue = [
    ...issuers,
    ...Object.values(wider)
      .filter((w) => !wanted.has(w.ticker))
      .map(({ ticker, name, cik }) => ({ ticker, name, cik })),
  ].sort((a, b) => (wider[a.ticker]?.readAt ?? '').localeCompare(wider[b.ticker]?.readAt ?? ''));

  let done = 0;
  const failed: string[] = [];
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      while (queue.length && Date.now() < stopAt) {
        const issuer = queue.shift()!;
        const known = wider[issuer.ticker];
        const next = await readWider(issuer, known).catch(() => null);
        if (!next || next === known) failed.push(issuer.ticker);
        else wider[issuer.ticker] = next;
        done += 1;
        if (done % 100 === 0) writeWider(wider);
      }
    })
  );
  writeWider(wider);
  console.log(`Read ${done - failed.length} companies, ${queue.length} left for the next run, ${Object.keys(wider).length} on file.`);
  if (failed.length) console.log(`No answer for ${failed.join(', ')}; earlier readings kept.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
