import type { Metadata } from 'next';
import { SITE_URL } from '@/lib/format';

export const metadata: Metadata = {
  title: 'Public Corrections Log',
  description:
    'Transparent log of data corrections, attribution updates, split adjustments, and editorial fixes on StockPitches.com.',
  alternates: { canonical: `${SITE_URL}/corrections` },
};

const CORRECTIONS_LOG = [
  {
    date: '2026-12-24',
    scope: 'Platform-Wide v2.0 Audit',
    summary: 'Purged all 32 placeholder v0.5 seed pitches, synthetic benchmark curves, and misattributed feed labels.',
    details:
      'Replaced prototype seed data with 7 HTTP-200 verified real US small/mid-cap pitches from Yet Another Value Blog, Value Don’t Lie, Clark Street Value, and The Bear Cave. Switched to real daily OHLCV bars, next-trading-day open returns against real IWM/SPY benchmarks, and true 1D close-to-close price changes.',
  },
];

export default function CorrectionsPage() {
  return (
    <div className="container page-shell" style={{ maxWidth: 860 }}>
      <div className="hero-eyebrow">Accountability</div>
      <h1 className="dossier-title" style={{ marginTop: 4 }}>
        Public Corrections Log
      </h1>
      <p style={{ color: 'var(--text-secondary)', marginBottom: 24 }}>
        Financial data platforms earn trust by publishing mistakes openly. If you are an author
        or reader who spots an inaccurate entry date, split adjustment, or attribution error,
        email <strong>corrections@stockpitches.com</strong>.
      </p>

      {CORRECTIONS_LOG.map((entry, idx) => (
        <article key={idx} className="dossier-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
            <span className="pill pill-emerald">{entry.scope}</span>
            <span className="mono" style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              {entry.date}
            </span>
          </div>
          <h2 style={{ marginBottom: 8 }}>{entry.summary}</h2>
          <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 14 }}>{entry.details}</p>
        </article>
      ))}
    </div>
  );
}
