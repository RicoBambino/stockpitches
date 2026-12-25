import type { Metadata } from 'next';
import { SITE_URL } from '@/lib/format';

export const metadata: Metadata = {
  title: 'Return, Benchmark & Living Thesis Methodology',
  description:
    'How StockPitches.com verifies stock pitches, measures returns from next trading day open vs. IWM/SPY, and evaluates Living Thesis claims via SEC EDGAR XBRL.',
  alternates: { canonical: `${SITE_URL}/methodology` },
};

export default function MethodologyPage() {
  return (
    <div className="container page-shell" style={{ maxWidth: 860 }}>
      <div className="hero-eyebrow">Transparency &amp; Auditability</div>
      <h1 className="dossier-title" style={{ marginTop: 4 }}>
        Methodology: Returns, Benchmarks &amp; Living Theses
      </h1>

      <section className="dossier-card" style={{ marginTop: 22 }}>
        <h2>1. Pitch Verification &amp; Human Review</h2>
        <p style={{ color: 'var(--text-secondary)' }}>
          Every published pitch on StockPitches.com must include a verified HTTP-200 link to the
          original public source, exact publication date, true author and publisher attribution,
          and a brief verbatim supporting excerpt. Automated RSS discoveries enter a private{' '}
          <code>pending_review</code> queue and are never auto-published without human review.
          Losing pitches are never deleted.
        </p>
      </section>

      <section className="dossier-card">
        <h2>2. Next-Trading-Day Open Return &amp; Benchmark Alpha</h2>
        <p style={{ color: 'var(--text-secondary)' }}>
          To prevent announcement-day pop and look-ahead bias, entry price is measured strictly at
          the <strong>split-adjusted opening price of the first trading day after publication</strong>{' '}
          (<code>T+1 open</code>). Returns for short pitches are inverted so a declining stock
          generates positive short return. Small caps (<code>&lt;$5B</code>) are benchmarked
          against <strong>IWM</strong> (Russell 2000 ETF); mid and large caps (<code>≥$5B</code>)
          are benchmarked against <strong>SPY</strong> (S&amp;P 500 ETF) over the exact same daily
          trading window. Daily <code>1D</code> changes reflect true prior-trading-day close to
          latest close.
        </p>
      </section>

      <section className="dossier-card">
        <h2>3. Living Thesis Claims &amp; SEC EDGAR XBRL Grading</h2>
        <p style={{ color: 'var(--text-secondary)' }}>
          Each verified pitch is decomposed into 3–5 falsifiable claims (revenue growth, gross or
          operating margins, share-count dilution guardrails, balance-sheet leverage, or named
          corporate catalysts). As official SEC EDGAR 10-Q, 10-K, 8-K, and Form 4 filings are
          published, each claim is graded objectively:
        </p>
        <ul className="debate-list" style={{ marginTop: 10 }}>
          <li><strong>ON TRACK / ACHIEVED:</strong> Latest official SEC filing meets or exceeds the claim threshold.</li>
          <li><strong>WATCH:</strong> Metric sits within a narrow tolerance band of the threshold or catalyst is pending.</li>
          <li><strong>BROKEN:</strong> Latest filing materially contradicts the core claim, triggering a Thesis Broken alert.</li>
          <li><strong>UNRESOLVED:</strong> Insufficient post-pitch SEC filings available yet.</li>
        </ul>
      </section>

      <section className="dossier-card">
        <h2>4. Author Sample-Size Disclosures</h2>
        <p style={{ color: 'var(--text-secondary)' }}>
          Small samples produce noisy win rates. Author profiles always display exact tracked pitch
          counts alongside mandatory confidence badges: <code>n &lt; 5</code> (Small sample — too
          early to judge), <code>5–14</code> (Emerging sample), and <code>15+</code> (Established).
        </p>
      </section>
    </div>
  );
}
