import type { Metadata } from 'next';
import { PUBLIC_RESEARCH_FEEDS } from '@/engine/sources';
import { getAllAuthors, getEngineRuns, getLiveStore } from '@/lib/repository';
import { formatDay, SITE_URL } from '@/lib/format';
import type { EngineRun } from '@/lib/types';

export const metadata: Metadata = {
  title: 'Data status',
  description: 'When the data was last updated, where it comes from, and what is missing.',
  alternates: { canonical: `${SITE_URL}/engine` },
};

/** Taken from the last run, because the job that fetches prices runs elsewhere with its own keys. */
function priceSource(run: EngineRun | undefined): string {
  const line = run?.details?.find((d) => d.startsWith('Market Data [')) ?? '';
  return line.match(/\[(Tiingo|EODHD)/)?.[1] ?? 'Yahoo Finance';
}

export default function StatusPage() {
  const store = getLiveStore();
  const runs = getEngineRuns().slice(0, 10);
  const unverified = store.calls.filter((c) => c.status === 'entry_unverified').length;
  const withheld = store.companies.filter((c) => c.dataNotes?.length).length;
  const pending = store.pitches.filter((p) => p.status === 'pending_review').length;
  const slugs = new Map(getAllAuthors().map((a) => [a.id, a.slug]));

  return (
    <div className="container page-shell" style={{ maxWidth: 900 }}>
      <header className="page-head">
        <h1>Data status</h1>
        <p>
          Last updated {formatDay(store.lastUpdatedAt)}. An update runs every six hours. Prices come from{' '}
          {priceSource(runs[0])}, and company figures from SEC EDGAR.
        </p>
      </header>

      <dl className="figures">
        <div>
          <dt>Posts read</dt>
          <dd>{store.pitches.length - pending}</dd>
        </div>
        <div>
          <dt>Waiting for review</dt>
          <dd>{pending}</dd>
        </div>
        <div>
          <dt>Calls without a confirmed entry</dt>
          <dd>{unverified}</dd>
        </div>
        <div>
          <dt>Companies with figures withheld</dt>
          <dd>{withheld}</dd>
        </div>
      </dl>

      <section className="section">
        <div className="section-head">
          <h2>Recent updates</h2>
        </div>
        <div className="table-card" role="region" aria-label="Recent updates" tabIndex={0}>
          <table className="data-table">
            <thead>
              <tr>
                <th>When</th>
                <th>Result</th>
                <th className="num">Feeds</th>
                <th className="num">New posts</th>
                <th className="num">Prices</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((r) => (
                <tr key={r.id}>
                  <td>
                    {formatDay(r.completedAt)}, {r.completedAt.slice(11, 16)} UTC
                  </td>
                  <td>{{ completed: 'Complete', partial: 'Partly complete', failed: 'Failed' }[r.status]}</td>
                  <td className="num mono">{r.sourcesScanned}</td>
                  <td className="num mono">{r.pitchesInserted}</td>
                  <td className="num mono">{r.pricesUpdated}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>What we read</h2>
          <p>Public feeds only. We store the title, the link and a short excerpt, never the article.</p>
        </div>
        <ul style={{ columns: '260px', margin: 0, padding: 0, listStyle: 'none' }}>
          {[...new Map(PUBLIC_RESEARCH_FEEDS.map((f) => [f.authorId, f])).values()].map((f) => (
            <li key={f.id} style={{ padding: '4px 0' }}>
              {slugs.has(f.authorId) ? (
                <a href={`/authors/${slugs.get(f.authorId)}`} className="text-link">
                  {f.authorFirm}
                </a>
              ) : (
                f.authorFirm
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
