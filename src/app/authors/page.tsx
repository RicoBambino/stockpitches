import type { Metadata } from 'next';
import Link from 'next/link';
import { AlertTriangle, Award, CheckCircle2 } from 'lucide-react';
import { getAllAuthors } from '@/lib/repository';
import { formatSignedPct, SITE_URL } from '@/lib/format';

export const metadata: Metadata = {
  title: 'Stock Pitch Authors — Transparent Next-Open Track Records',
  description:
    'Honest performance profiles for public equity research authors, measured from next trading day open against IWM/SPY with mandatory sample-size warnings.',
  alternates: { canonical: `${SITE_URL}/authors` },
};

function SampleBadge({ count }: { count: number }) {
  if (count >= 15) {
    return <span className="pill pill-emerald">Established (n={count})</span>;
  }
  if (count >= 5) {
    return <span className="pill pill-amber">Emerging (n={count})</span>;
  }
  return (
    <span className="pill pill-neutral" title="Too few tracked pitches for statistical significance">
      <AlertTriangle size={11} /> Small sample (n={count})
    </span>
  );
}

export default function AuthorsPage() {
  const authors = getAllAuthors();

  return (
    <div className="container page-shell">
      <div style={{ marginBottom: 24 }}>
        <div className="hero-eyebrow">Transparent Track Records</div>
        <h1 className="dossier-title" style={{ marginTop: 4 }}>
          Verified Publishers &amp; Author Profiles
        </h1>
        <p style={{ color: 'var(--text-secondary)', maxWidth: 740, margin: '8px 0 0' }}>
          Every author is credited strictly under their real publication name. Returns are measured
          from the <strong>next trading day&apos;s open</strong> against IWM/SPY, losing pitches
          remain permanently visible, and small sample sizes are explicitly flagged.
        </p>
      </div>

      <div className="table-card">
        <table className="data-table">
          <thead>
            <tr>
              <th>Author / Publisher</th>
              <th>Type</th>
              <th>Sample Confidence</th>
              <th className="num">Hit Rate</th>
              <th className="num">Avg Return</th>
              <th className="num">Avg Alpha</th>
              <th className="num">Best Tracked Call</th>
            </tr>
          </thead>
          <tbody>
            {authors.map((author) => (
              <tr key={author.id}>
                <td>
                  <Link
                    href={`/authors/${author.slug}`}
                    style={{ fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6 }}
                  >
                    {author.firm}
                    {author.verified && <CheckCircle2 size={14} color="var(--accent-emerald)" />}
                  </Link>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{author.name}</div>
                </td>
                <td>
                  <span className="pill pill-outline">{author.authorType}</span>
                </td>
                <td>
                  <SampleBadge count={author.pitchCount} />
                </td>
                <td className="num mono" style={{ fontWeight: 700 }}>
                  {author.pitchCount > 0 ? `${author.hitRatePct.toFixed(1)}%` : '—'}
                </td>
                <td
                  className="num mono"
                  style={{
                    color:
                      author.avgReturnPct >= 0
                        ? 'var(--accent-emerald)'
                        : 'var(--accent-crimson)',
                  }}
                >
                  {author.pitchCount > 0 ? formatSignedPct(author.avgReturnPct) : '—'}
                </td>
                <td className="num">
                  {author.pitchCount > 0 ? (
                    <span
                      className={`pill mono ${
                        author.avgAlphaPct >= 0 ? 'pill-emerald' : 'pill-crimson'
                      }`}
                    >
                      {formatSignedPct(author.avgAlphaPct)} α
                    </span>
                  ) : (
                    '—'
                  )}
                </td>
                <td className="num">
                  {author.bestCallTicker ? (
                    <Link
                      href={`/stocks/${author.bestCallTicker.toLowerCase()}`}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                    >
                      <Award size={13} color="var(--accent-amber)" />
                      <span className="ticker-badge">{author.bestCallTicker}</span>
                      <span
                        className="mono"
                        style={{
                          fontSize: 12,
                          fontWeight: 700,
                          color:
                            author.bestCallReturnPct >= 0
                              ? 'var(--accent-emerald)'
                              : 'var(--accent-crimson)',
                        }}
                      >
                        {formatSignedPct(author.bestCallReturnPct)}
                      </span>
                    </Link>
                  ) : (
                    '—'
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
