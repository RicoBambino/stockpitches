import type { Metadata } from 'next';
import Link from 'next/link';
import { Award, CheckCircle2 } from 'lucide-react';
import { getAllAuthors } from '@/lib/repository';
import { formatSignedPct, SITE_URL } from '@/lib/format';

export const metadata: Metadata = {
  title: 'Top Fund Managers & Stock Pitch Authors — Verified Alpha Leaderboard',
  description:
    'Compare stock-picking funds, independent newsletters, and activist monitors ranked by verified hit rate and excess return (alpha) vs. the S&P 500 since pitch date.',
  alternates: { canonical: `${SITE_URL}/authors` },
};

export default function AuthorsPage() {
  const authors = getAllAuthors();

  return (
    <div className="container page-shell">
      <div style={{ marginBottom: 24 }}>
        <div className="hero-eyebrow">Verified Track Records</div>
        <h1 className="dossier-title" style={{ marginTop: 4 }}>
          Fund Managers &amp; Analysts Ranked by Alpha
        </h1>
        <p style={{ color: 'var(--text-secondary)', maxWidth: 720, margin: '8px 0 0' }}>
          Unlike static pitch directories, StockPitches.com benchmarks every published thesis
          against the S&amp;P 500 from the exact date it was published so you can see who actually
          beats the market.
        </p>
      </div>

      <div className="table-card">
        <table className="data-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Author / Fund</th>
              <th>Source Type</th>
              <th className="num">Tracked Pitches</th>
              <th className="num">Hit Rate</th>
              <th className="num">Avg Return</th>
              <th className="num">Avg Alpha vs S&amp;P</th>
              <th className="num">Best Call</th>
            </tr>
          </thead>
          <tbody>
            {authors.map((author, i) => (
              <tr key={author.id}>
                <td className="mono" style={{ fontWeight: 700, color: 'var(--text-muted)' }}>
                  {i + 1}
                </td>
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
                <td className="num mono">{author.pitchCount}</td>
                <td className="num mono" style={{ fontWeight: 700 }}>
                  {author.hitRatePct.toFixed(1)}%
                </td>
                <td className="num mono">{formatSignedPct(author.avgReturnPct)}</td>
                <td className="num">
                  <span className="pill pill-emerald mono">
                    {formatSignedPct(author.avgAlphaPct)} α
                  </span>
                </td>
                <td className="num">
                  <Link
                    href={`/stocks/${author.bestCallTicker.toLowerCase()}`}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                  >
                    <Award size={13} color="var(--accent-amber)" />
                    <span className="ticker-badge">{author.bestCallTicker}</span>
                    <span className="mono" style={{ fontSize: 12, color: 'var(--accent-emerald)', fontWeight: 700 }}>
                      {formatSignedPct(author.bestCallReturnPct)}
                    </span>
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
