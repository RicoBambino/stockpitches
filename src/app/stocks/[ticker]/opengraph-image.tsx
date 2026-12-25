import { ImageResponse } from 'next/og';
import { getCompanyBySlugOrTicker } from '@/lib/repository';
import { formatSignedPct } from '@/lib/format';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function StockOpenGraphImage({
  params,
}: {
  params: Promise<{ ticker: string }>;
}) {
  const { ticker } = await params;
  const co = getCompanyBySlugOrTicker(ticker);
  const sym = co?.ticker ?? ticker.toUpperCase();
  const name = co?.name ?? 'Verified Equity Pitch';
  const alpha = co ? formatSignedPct(co.avgAlphaPct) : '—';
  const bench = co?.benchmarkTicker ?? 'IWM';
  const price = co ? `$${co.currentPrice.toFixed(2)}` : '';

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: '#0d1520',
          color: '#f8fafc',
          padding: '56px 64px',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontSize: 28, fontWeight: 700, color: '#34d399' }}>
            StockPitches.com · Living Thesis Tracker
          </div>
          <div
            style={{
              fontSize: 22,
              padding: '8px 18px',
              borderRadius: 999,
              background: 'rgba(16,185,129,0.16)',
              color: '#34d399',
              fontWeight: 700,
            }}
          >
            Verified SEC XBRL + T+1 Open Returns
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ fontSize: 82, fontWeight: 800, letterSpacing: '-0.03em' }}>{sym}</div>
          <div style={{ fontSize: 40, color: '#cbd5e1' }}>{name}</div>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            borderTop: '1px solid rgba(255,255,255,0.14)',
            paddingTop: 26,
            fontSize: 28,
          }}
        >
          <div style={{ display: 'flex' }}>{`Last Close: ${price || 'N/A'}`}</div>
          <div
            style={{
              display: 'flex',
              color: (co?.avgAlphaPct ?? 0) >= 0 ? '#34d399' : '#fb7185',
              fontWeight: 700,
            }}
          >
            {`Alpha vs. ${bench}: ${alpha}`}
          </div>
        </div>
      </div>
    ),
    { ...size }
  );
}
