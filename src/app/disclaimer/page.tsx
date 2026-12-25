import type { Metadata } from 'next';
import { SITE_URL } from '@/lib/format';

export const metadata: Metadata = {
  title: 'Financial Research Disclaimer',
  alternates: { canonical: `${SITE_URL}/disclaimer` },
};

export default function DisclaimerPage() {
  return (
    <div className="container page-shell" style={{ maxWidth: 820 }}>
      <h1 className="dossier-title">Financial Research Disclaimer</h1>
      <div className="dossier-card" style={{ marginTop: 18 }}>
        <p style={{ color: 'var(--text-secondary)' }}>
          StockPitches.com is an independent software and data-tracking platform, not a registered
          investment adviser, broker-dealer, or financial analyst. All stock pitches, Living Thesis
          claim evaluations, SEC EDGAR summaries, and benchmark return statistics are provided
          &ldquo;as is&rdquo; for informational purposes only.
        </p>
        <p style={{ color: 'var(--text-secondary)' }}>
          Past performance of any author, fund, or stock pitch is not indicative of future results.
          Investing in small- and mid-cap equities involves substantial risk of loss. Always
          conduct independent due diligence, read original SEC filings directly, and consult a
          qualified financial advisor before making investment decisions.
        </p>
      </div>
    </div>
  );
}
