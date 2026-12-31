import { Suspense } from 'react';
import { cookies } from 'next/headers';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  getAllCompanies,
  getCalls,
  getCallsForCompany,
  getClaimsForCompany,
  getCompanyBySlugOrTicker,
  getHistory,
  getLiveStore,
  getPitchesForCompany,
  toJournalStock,
} from '@/lib/repository';
import { getServerEntitlement } from '@/lib/auth';
import { evaluateDossierAccess, METER_COOKIE_NAME, verifyMeterCookie, type DossierAccessState } from '@/lib/meter';
import { formatCurrency, formatDay, formatMarketCap, formatUsdCompact, SITE_NAME, SITE_URL, withReferralUtm } from '@/lib/format';
import { toIdeaRow } from '@/lib/ideas';
import { chartRange } from '@/lib/series';
import { HORIZONS } from '@/engine/calls';
import { INSIDER_WINDOW_DAYS, summarizeInsiders } from '@/engine/signal-score';
import type { Call, ClaimStatus, Company, CoverageReason, ThesisClaim } from '@/lib/types';
import { valuationBase } from '@/engine/valuation-base';
import { growthNeeded, START_MULTIPLE, START_WANT, START_YEARS, startingPoint } from '@/lib/valuation';
import { AddCheck } from '@/components/AddCheck';
import { AddToPortfolio } from '@/components/AddToPortfolio';
import { FilingProgress } from '@/components/FilingProgress';
import { JournalCard } from '@/components/Journal';
import { Ledger } from '@/components/Ledger';
import { PriceAlertCard } from '@/components/PriceAlertForm';
import { StockChart } from '@/components/StockChart';
import { UnlockDossier } from '@/components/UnlockDossier';
import { Health, Pct, Side, SignalMeter } from '@/components/ui';
import styles from './page.module.css';

// Every known page is built ahead of time, so there is no loading state to stream.
export const instant = false;

export function generateStaticParams() {
  return getAllCompanies().map((c) => ({ ticker: c.slug }));
}

function headline(company: Company, calls: Call[]): string {
  const lead = calls[0];
  if (!lead) return `${company.name} has been discussed by the authors we track, but nobody has made a clear call.`;
  const who = `${lead.authorFirm} ${lead.direction === 'short' ? 'published a short case on' : 'pitched'} ${company.name} on ${formatDay(lead.publishedAt)}.`;
  if (lead.status !== 'scored') return who;
  const ahead = lead.alphaPct! >= 0;
  return `${who} The call is ${Math.abs(lead.alphaPct!)} points ${ahead ? 'ahead of' : 'behind'} ${lead.benchmarkTicker}.`;
}

export async function generateMetadata({ params }: { params: Promise<{ ticker: string }> }): Promise<Metadata> {
  const company = getCompanyBySlugOrTicker((await params).ticker);
  if (!company) return { title: 'Stock not found' };
  const title = `${company.name} (${company.ticker}): the pitch, the result, the filings`;
  const description = headline(company, getCallsForCompany(company.id));
  const url = `${SITE_URL}/stocks/${company.slug}`;
  const types = { 'application/rss+xml': `${url}/feed.xml` };
  return { title, description, alternates: { canonical: url, types }, openGraph: { title, description, url, type: 'article' } };
}

const CLAIM_TEXT: Record<ClaimStatus, { label: string; tone: string }> = {
  on_track: { label: 'Passes', tone: 'up' },
  achieved: { label: 'Met', tone: 'up' },
  watch: { label: 'Near miss', tone: styles.close },
  broken: { label: 'Fails', tone: 'down' },
  unresolved: { label: 'No data yet', tone: 'muted' },
};

const MENTION_TEXT: Record<CoverageReason, string> = {
  roundup: 'Link roundup',
  update_only: 'Update without a new call',
  neutral: 'Neutral commentary',
  direction_unclear: 'No clear side taken',
  subject_unverified: 'Mostly about something else',
  closed_position: 'Closed a position',
  interview: 'Interview',
  not_research: 'Not research',
};

function distinctClaims(claims: ThesisClaim[]): ThesisClaim[] {
  return [...new Map(claims.map((c) => [c.statement, c])).values()];
}

function CallCard({ call }: { call: Call }) {
  return (
    <article className={styles.call}>
      <header>
        <div>
          <p className={styles.callWho}>
            <Side direction={call.direction} /> <Link href={`/authors/${call.authorSlug}`}>{call.authorFirm}</Link>
            <span className="muted"> {formatDay(call.publishedAt)}</span>
          </p>
          <h3>
            <a href={withReferralUtm(call.sourceUrl)} target="_blank" rel="noopener">
              {call.headline}
            </a>
          </h3>
        </div>
        <div className={styles.callEnd}>
          <Health value={call.health} />
          <Link href={`/calls/${call.id}`} className="text-link small">
            See the receipt
          </Link>
        </div>
      </header>
      {call.entryPrice !== null ? (
        <dl className="figures">
          <div>
            <dt>Since entry</dt>
            <dd>
              <Pct value={call.returnPct} />
              <small>
                {formatCurrency(call.entryPrice)} on {formatDay(call.entryDate!)}
              </small>
            </dd>
          </div>
          <div>
            <dt>Versus {call.benchmarkTicker}</dt>
            <dd>
              <Pct value={call.alphaPct} />
              <small>
                {call.status === 'too_new' ? 'Too new to score' : `index ${call.benchmarkPct! > 0 ? '+' : ''}${call.benchmarkPct}%`}
              </small>
            </dd>
          </div>
          <div>
            <dt>Best and worst point</dt>
            <dd>
              <Pct value={call.bestPct} digits={0} /> <Pct value={call.worstPct} digits={0} />
              <small>{call.sessionsOpen} sessions open</small>
            </dd>
          </div>
          {call.targetPrice !== null && (
            <div>
              <dt>Author’s target</dt>
              <dd>
                {formatCurrency(call.targetPrice)}
                <small>{((call.targetPrice / call.lastPrice! - 1) * 100).toFixed(0)}% from here</small>
              </dd>
            </div>
          )}
        </dl>
      ) : (
        <p className="muted small">
          Published before our price history begins, so we cannot confirm the entry price. The call is listed but does not
          count toward the author’s record.
        </p>
      )}
      {Object.keys(call.horizons).length > 0 && (
        <p className={styles.horizons}>
          {HORIZONS.filter((h) => call.horizons[h.key]).map((h) => (
            <span key={h.key}>
              After {h.label}: <Pct value={call.horizons[h.key]!.alphaPct} /> versus the index
            </span>
          ))}
        </p>
      )}
      {(call.basis === 'inferred' || call.isPaywalledSource) && (
        <p className="muted small">
          {call.basis === 'inferred' && 'The author did not label a side. We read it from the write-up. '}
          {call.isPaywalledSource && 'The full article is for the author’s subscribers.'}
        </p>
      )}
    </article>
  );
}

function Checks({ claims, calls, full }: { claims: ThesisClaim[]; calls: Call[]; full: boolean }) {
  const groups = calls
    .map((call) => ({ call, claims: distinctClaims(claims.filter((c) => call.pitchIds.includes(c.pitchId))) }))
    .filter((g) => g.claims.length);
  if (!groups.length) return <p className="muted">No checks yet. They start with the first call.</p>;
  return groups.map(({ call, claims: list }) => {
    const own = list.some((c) => c.origin === 'thesis');
    return (
      <div key={call.id} className={styles.checkGroup}>
        <p className="muted small">
          {own
            ? `Numbers this ${call.direction} case depends on, taken from the write-up.`
            : `Our standard checks for a ${call.direction}. They are not claims the author made.`}
        </p>
        <ul className={styles.checks}>
          {list.map((c) => (
            <li key={c.id}>
              <strong className={CLAIM_TEXT[c.status].tone}>{CLAIM_TEXT[c.status].label}</strong>
              <div>
                {c.statement}
                {full && c.latestEvidenceSummary && <p>{c.latestEvidenceSummary}</p>}
                {full && c.latestFilingUrl && (
                  <a href={c.latestFilingUrl} target="_blank" rel="noopener" className="text-link small">
                    {c.latestFilingDate ? `SEC filing from ${formatDay(c.latestFilingDate)}` : 'SEC filings'}
                  </a>
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>
    );
  });
}

function Evidence({ company, access }: { company: Company; access: DossierAccessState }) {
  const calls = getCallsForCompany(company.id);
  const claims = getClaimsForCompany(company.id);
  const trades = company.insiderTrades ?? [];
  const full = access.hasFullAccess;
  const asOf = getLiveStore().lastUpdatedAt;
  const insiders = summarizeInsiders(trades, asOf);

  return (
    <>
      <section className="card">
        <h2>Do the filings back it up?</h2>
        <Checks claims={claims} calls={calls} full={full} />
      </section>

      {!full && (
        <UnlockDossier
          slug={company.slug}
          remaining={access.remainingFreeReads}
          limit={access.freeLimit}
          contents={[
            claims.length ? 'the filing behind each check' : null,
            calls.length ? 'what makes up the signal' : null,
            trades.length ? `${trades.length} insider trades` : null,
          ].filter((v): v is string => v !== null)}
        />
      )}

      {full && calls.length > 0 && company.signal && (
        <section className="card">
          <h2>What makes up the signal</h2>
          <p className="muted small">
            Each part runs from 0 to 100, with 50 as neutral. Parts without evidence are left out, and thin evidence pulls
            the total toward 50.
          </p>
          <ul className={styles.pillars}>
            {company.signal.pillars.map((p) => (
              <li key={p.key}>
                <div>
                  <strong>{p.label}</strong> <span className="muted small">{p.weight}% weight</span>
                  <p>{p.detail}</p>
                </div>
                <SignalMeter score={p.score} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {full && trades.length > 0 && (
        <section className="card">
          <h2>What insiders did</h2>
          <p className={styles.insiderLine}>
            {insiders.buyers
              ? `${insiders.buyers} ${insiders.buyers === 1 ? 'person' : 'people'} bought ${formatUsdCompact(insiders.buyUsd)} on the open market in the last ${INSIDER_WINDOW_DAYS} days. `
              : `No open-market buying in the last ${INSIDER_WINDOW_DAYS} days. `}
            {insiders.sellUsd > 0 && `Sales came to ${formatUsdCompact(insiders.sellUsd)}, which is often routine.`}
          </p>
          <div className="table-card">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Who</th>
                  <th>Action</th>
                  <th className="num">Value</th>
                </tr>
              </thead>
              <tbody>
                {trades.slice(0, 12).map((t) => (
                  <tr key={t.id}>
                    <td>{formatDay(t.transactionDate)}</td>
                    <td>
                      {t.insiderName}
                      <div className="muted small">{t.insiderRole}</div>
                    </td>
                    <td className={t.transactionType === 'buy' ? 'up' : ''}>
                      <a href={t.filingUrl} target="_blank" rel="noopener" className="text-link">
                        {t.transactionType === 'buy' ? 'Bought' : 'Sold'}
                      </a>
                    </td>
                    <td className="num mono">{formatUsdCompact(t.valueUsd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}

async function EntitledEvidence({ slug }: { slug: string }) {
  const company = getCompanyBySlugOrTicker(slug)!;
  const [{ isPro }, jar] = await Promise.all([getServerEntitlement(), cookies()]);
  const unlockedSlugs = verifyMeterCookie(jar.get(METER_COOKIE_NAME)?.value);
  return <Evidence company={company} access={evaluateDossierAccess({ isPro, slug, unlockedSlugs })} />;
}

export default async function StockPage({ params }: { params: Promise<{ ticker: string }> }) {
  const company = getCompanyBySlugOrTicker((await params).ticker);
  if (!company) notFound();

  const calls = getCallsForCompany(company.id);
  const mentions = getPitchesForCompany(company.id).filter((p) => p.classification?.kind === 'coverage');
  const firstEntry = calls.map((c) => c.entryDate).filter((d): d is string => d !== null).sort()[0] ?? null;
  const ranges = [
    firstEntry && { label: 'Since the first call', data: chartRange(company.ticker, company.benchmarkTicker, firstEntry) },
    { label: '6 months', data: chartRange(company.ticker, company.benchmarkTicker, null, 126) },
    { label: 'All history', data: chartRange(company.ticker, company.benchmarkTicker, null) },
  ].flatMap((r) => (r && r.data ? [{ label: r.label, ...r.data }] : []));
  const history = getHistory(company.ticker);
  const firstCall = calls.at(-1);
  const priced = valuationBase(company, history);
  // Revenue growth says little about a lender or a property company.
  const base = priced?.financial ? null : priced;
  const opening = base && startingPoint(base);
  const needed = base ? growthNeeded(base, opening!) : 0;
  const related = getCalls()
    .filter((c) => c.sectorSlug === company.sectorSlug && c.companyId !== company.id)
    .slice(0, 5)
    .map(toIdeaRow);

  const facts: [string, string | null][] = [
    ['Market value', formatMarketCap(company.marketCapUsdM)],
    ['Revenue growth', company.revenueGrowthYoyPct === null ? null : `${company.revenueGrowthYoyPct}%`],
    ['Operating margin', company.operatingMarginPct === null ? null : `${company.operatingMarginPct}%`],
    ['Free cash flow yield', company.fcfYieldPct === null ? null : `${company.fcfYieldPct}%`],
    ['Return on capital', company.roicPct === null ? null : `${company.roicPct}%`],
    ['Price to earnings', company.peRatio === null ? null : `${company.peRatio}x`],
    ['EV to EBITDA', company.evEbitda === null ? null : `${company.evEbitda}x`],
    ['Net debt to EBITDA', company.netDebtEbitda === null ? null : `${company.netDebtEbitda}x`],
  ];

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: `${company.name} (${company.ticker}): the pitch, the result, the filings`,
    description: headline(company, calls),
    dateModified: company.updatedAt,
    publisher: { '@type': 'Organization', name: SITE_NAME, url: SITE_URL },
    mainEntityOfPage: `${SITE_URL}/stocks/${company.slug}`,
  };

  return (
    <div className="container page-shell">
      <script
        type="application/ld+json"
        // Company text comes from third-party feeds, so "<" is escaped to keep it inside the script tag.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/#ideas">Ideas</Link>
        <span aria-hidden="true">/</span>
        <Link href={`/sectors/${company.sectorSlug}`}>{company.sector}</Link>
        <span aria-hidden="true">/</span>
        <span>{company.ticker}</span>
      </nav>

      <header className={styles.top}>
        <div>
          <h1 className="display">
            {company.name} <span className="mono">{company.ticker}</span>
          </h1>
          <p className={styles.about}>{company.description}</p>
          <p className={styles.verdict}>{headline(company, calls)}</p>
        </div>
        <div className={styles.quick}>
          <dl>
            <div>
              <dt>Last close</dt>
              <dd>
                {company.currentPrice > 0 ? formatCurrency(company.currentPrice, company.currency) : 'n/a'}{' '}
                <small>
                  <Pct value={company.priceChange1dPct} digits={2} />
                </small>
              </dd>
            </div>
            <div>
              <dt>Signal</dt>
              <dd>
                <SignalMeter score={company.signal?.score} large />
              </dd>
            </div>
          </dl>
          <AddToPortfolio ticker={company.ticker} />
        </div>
      </header>

      <div className={styles.grid}>
        <div className={styles.main}>
          {ranges.length > 0 && (
            <section className="card">
              <h2>
                {company.name} against {company.benchmarkTicker}
              </h2>
              <StockChart
                ticker={company.ticker}
                benchmark={company.benchmarkTicker}
                ranges={ranges}
                markers={calls
                  .filter((c) => c.entryDate)
                  .map((c) => ({
                    date: c.entryDate!,
                    direction: c.direction,
                    label: `${c.authorFirm} went ${c.direction} at ${formatCurrency(c.entryPrice!)}`,
                  }))}
              />
            </section>
          )}

          {calls.length > 0 && (
            <section className="card">
              <h2>{calls.length === 1 ? 'The call' : `The calls (${calls.length})`}</h2>
              {calls.map((c) => (
                <CallCard key={c.id} call={c} />
              ))}
              <Link href="/timing" className="text-link small">
                Is it too late? See how calls do as they age
              </Link>
            </section>
          )}

          {history && (
            <FilingProgress
              history={history}
              name={company.name}
              call={firstCall ? { date: firstCall.publishedAt.slice(0, 10), author: firstCall.authorFirm, first: calls.length > 1 } : null}
            />
          )}

          <Suspense fallback={<div className="card muted">Loading the evidence</div>}>
            <EntitledEvidence slug={company.slug} />
          </Suspense>

          {mentions.length > 0 && (
            <section className="card">
              <h2>Also mentioned in</h2>
              <p className="muted small">These posts discuss {company.name} without making a call, so they are not scored.</p>
              <ul className={styles.mentions}>
                {mentions.slice(0, 8).map((p) => (
                  <li key={p.id}>
                    <a href={withReferralUtm(p.canonicalUrl)} target="_blank" rel="noopener">
                      {p.title}
                    </a>
                    <span className="muted small">
                      {p.authorFirm}, {formatDay(p.publishedAt)}. {MENTION_TEXT[p.classification!.reason!]}.
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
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
            {company.cik && (
              <a
                className="text-link small"
                href={`https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${company.cik}`}
                target="_blank"
                rel="noopener"
              >
                All SEC filings
              </a>
            )}
          </section>
          {base && (
            <section className="card">
              <h2>What the price assumes</h2>
              <p className={styles.assumes}>
                To earn {START_WANT}% a year for {START_YEARS} years, revenue{' '}
                <strong>{needed < 0 ? `can shrink ${Math.abs(needed)}%` : `has to grow ${needed}%`} a year</strong>.
                {base.growthPct !== null && ` It ${base.growthPct < 0 ? 'shrank' : 'grew'} ${Math.abs(base.growthPct)}% last year.`}
              </p>
              <p className="muted small">
                With a {opening!.margin}% profit margin and {START_MULTIPLE} times profit at the end.
              </p>
              <Link href={`/valuation?stock=${company.slug}`} className="text-link small">
                Change the assumptions
              </Link>
            </section>
          )}
          <JournalCard stock={toJournalStock(company)} />
          {company.currentPrice > 0 && <PriceAlertCard ticker={company.ticker} last={company.currentPrice} />}
          <AddCheck
            ticker={company.ticker}
            name={company.name}
            values={{
              revenueGrowthYoyPct: company.revenueGrowthYoyPct,
              operatingMarginPct: company.operatingMarginPct,
              fcfYieldPct: company.fcfYieldPct,
              roicPct: company.roicPct,
              netDebtEbitda: company.netDebtEbitda,
              peRatio: company.peRatio,
              evEbitda: company.evEbitda,
              currentPrice: company.currentPrice,
            }}
          />
        </aside>
      </div>

      {related.length > 0 && (
        <section className="section">
          <div className="section-head">
            <h2>More {company.sector.toLowerCase()} calls</h2>
            <Link href={`/sectors/${company.sectorSlug}`} className="text-link">
              See the sector
            </Link>
          </div>
          <Ledger rows={related} />
        </section>
      )}
    </div>
  );
}
