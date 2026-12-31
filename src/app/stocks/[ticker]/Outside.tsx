import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { AddCheck } from '@/components/AddCheck';
import { AddToPortfolio } from '@/components/AddToPortfolio';
import { BeforeResults } from '@/components/BeforeResults';
import { CompanyNews } from '@/components/CompanyNews';
import { DividendCard } from '@/components/DividendCard';
import { OwnersCard } from '@/components/OwnersCard';
import { RisksCard } from '@/components/RisksCard';
import { readDividend } from '@/engine/dividend';
import { getDeeper } from '@/lib/deeper';
import { readOwners, readRisks } from '@/lib/read-listed';
import { FilingProgress } from '@/components/FilingProgress';
import { InsiderTrades } from '@/components/InsiderTrades';
import { JournalCard } from '@/components/Journal';
import { OlderOn } from '@/components/OlderCalls';
import { ResultsCard } from '@/components/ResultsCard';
import { FILING_DAYS } from '@/engine/enrich';
import { WARNING_KINDS } from '@/engine/filing-notes';
import { isFinancialCompany } from '@/engine/plausibility';
import { announcedOn, reportsSince } from '@/engine/results-report';
import { formatDay } from '@/lib/format';
import { nameOfListed, openOutside, type OutsideStock } from '@/lib/outside';
import { getOlderOn, toJournalStock } from '@/lib/repository';
import type { RiskRecord } from '@/engine/risk-factors';
import type { Company } from '@/lib/types';
import styles from './page.module.css';

/** The state of the company in a sentence, for the top of the page and for search results. */
export function outsideHeadline({ company, notes, gap }: OutsideStock): string {
  const warnings = notes.filter((n) => WARNING_KINDS.has(n.kind)).length;
  const reported = company.revenueGrowthYoyPct;
  const growth = reported === null ? '' : ` Revenue ${reported < 0 ? 'fell' : 'grew'} ${Math.abs(reported)}% in its latest report.`;
  const before = getOlderOn(company.ticker).length;
  const pitched = before
    ? `We have no current call on ${company.name}, only ${before === 1 ? 'an older one' : `${before} older ones`}.`
    : `Nobody we follow has pitched ${company.name} yet.`;
  const news = warnings
    ? ` Its filings of the past year hold ${warnings} ${warnings === 1 ? 'warning' : 'warnings'}.`
    : gap === 'none'
      ? ''
      : ` ${gap === 'part' ? 'The filings we could open' : 'Its filings of the past year'} hold no warnings.`;
  return `${pitched}${growth}${news}`;
}

/** The engine keeps these for the larger companies. For any other, a reading that fails only leaves its card out. */
async function Owners({ company, asOf }: { company: Company; asOf: string }) {
  let file = getDeeper().owners[company.ticker];
  if (!file && company.cik) {
    await connection();
    file = await readOwners(company.cik).catch(() => file);
  }
  return <OwnersCard name={company.name} file={file} asOf={asOf} />;
}

async function Risks({ company }: { company: Company }) {
  const known = getDeeper();
  // A company in the owners file has been looked at, so no record means there was nothing to compare.
  let record: RiskRecord | null = known.risks[company.ticker] ?? null;
  if (!record && !known.owners[company.ticker] && company.cik) {
    await connection();
    record = await readRisks(company.cik).catch(() => null);
  }
  return <RisksCard name={company.name} record={record} />;
}

export async function Outside({ ticker }: { ticker: string }) {
  const name = nameOfListed(ticker);
  if (!name) notFound();
  let stock = await openOutside(ticker).catch(() => null);
  if (!stock) {
    // A failed reading must not be stored as the page, so the next visitor gets a fresh try.
    await connection();
    stock = await openOutside(ticker).catch(() => null);
  }
  if (!stock) {
    return (
      <>
        <h1 className="display">{name}</h1>
        <p className="empty">The SEC did not answer just now, so we cannot show its filings. Please reload the page in a minute.</p>
      </>
    );
  }
  const { company, history, notes, gap, readAt, foreign, preview } = stock;
  const since = new Date(Date.parse(readAt) - FILING_DAYS * 86_400_000).toISOString().slice(0, 10);
  const results = reportsSince(history, since, isFinancialCompany(company)).map((report) => ({
    report,
    announced: announcedOn(report, notes),
    reaction: null,
  }));
  const facts: [string, string | null][] = [
    ['Revenue growth', company.revenueGrowthYoyPct === null ? null : `${company.revenueGrowthYoyPct}%`],
    ['Operating margin', company.operatingMarginPct === null ? null : `${company.operatingMarginPct}%`],
    ['Return on capital', company.roicPct === null ? null : `${company.roicPct}%`],
    ['Net debt to EBITDA', company.netDebtEbitda === null ? null : `${company.netDebtEbitda}x`],
    ['Share count, one year', company.sharesChangeYoyPct == null ? null : `${company.sharesChangeYoyPct > 0 ? '+' : ''}${company.sharesChangeYoyPct}%`],
  ];
  const readable = history !== null || facts.some(([, v]) => v !== null);

  return (
    <>
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/#ideas">Ideas</Link>
        <span aria-hidden="true">/</span>
        <span>{company.ticker}</span>
      </nav>
      <header className={styles.top}>
        <div>
          <h1 className="display">
            {company.name} <span className="mono">{company.ticker}</span>
          </h1>
          <p className={styles.about}>{company.description}</p>
          <p className={styles.verdict}>{outsideHeadline(stock)}</p>
        </div>
        <div className={styles.quick}>
          <AddToPortfolio ticker={company.ticker} />
        </div>
      </header>

      <div className={styles.grid}>
        <div className={styles.main}>
          <BeforeResults name={company.name} preview={preview} />
          {!readable && (
            <section className="card">
              <h2>No figures to show</h2>
              <p style={{ marginBottom: 0 }}>
                {foreign
                  ? `${company.name} is a foreign company whose yearly figures we could not read. What it told the SEC during the year is below.`
                  : 'Funds do not file the kind of report we read, so there are no figures for this one.'}
              </p>
            </section>
          )}
          <ResultsCard name={company.name} entries={results} />
          {history && <FilingProgress history={history} name={company.name} call={null} />}
          <DividendCard name={company.name} view={readDividend(company, history)} />
          <CompanyNews name={company.name} notes={notes} gap={gap} foreign={foreign} />
          <Suspense fallback={<p className="card muted">Looking up who owns more than 5%.</p>}>
            <Owners company={company} asOf={readAt} />
          </Suspense>
          <Suspense fallback={<p className="card muted">Comparing the last two annual reports. This takes a few seconds the first time.</p>}>
            <Risks company={company} />
          </Suspense>
          <OlderOn ticker={company.ticker} name={company.name} />
          <InsiderTrades trades={company.insiderTrades ?? []} asOf={readAt} />
        </div>
        <aside className={styles.side}>
          <section className="card">
            <h2>From the filings</h2>
            <dl className={styles.facts}>
              {facts.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd className={value ? 'mono' : 'muted'}>{value ?? 'n/a'}</dd>
                </div>
              ))}
            </dl>
            {company.dataNotes?.map((note) => (
              <p key={note} className={styles.note}>
                {note}
              </p>
            ))}
            <p className="muted small">
              Read on {formatDay(readAt.slice(0, 10))}. We have no share price for this one, so anything that needs a price is left out.
            </p>
            <a className="text-link small" href={`https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${company.cik}`} target="_blank" rel="noopener">
              All SEC filings
            </a>
          </section>
          <JournalCard stock={toJournalStock(company)} />
          <AddCheck
            ticker={company.ticker}
            name={company.name}
            values={{
              revenueGrowthYoyPct: company.revenueGrowthYoyPct,
              operatingMarginPct: company.operatingMarginPct,
              fcfYieldPct: null,
              roicPct: company.roicPct,
              netDebtEbitda: company.netDebtEbitda,
              peRatio: null,
              evEbitda: null,
              currentPrice: 0,
            }}
          />
        </aside>
      </div>
    </>
  );
}
