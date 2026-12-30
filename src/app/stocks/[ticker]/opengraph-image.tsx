import { ImageResponse } from 'next/og';
import { getCallsForCompany, getCompanyBySlugOrTicker } from '@/lib/repository';
import { formatDay, formatSignedPct } from '@/lib/format';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = 'The latest call on this stock and its result against the index';

export default async function StockImage({ params }: { params: Promise<{ ticker: string }> }) {
  const { ticker } = await params;
  const company = getCompanyBySlugOrTicker(ticker);
  const call = company ? getCallsForCompany(company.id)[0] : undefined;
  const alpha = call?.status === 'scored' ? call.alphaPct : null;

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: '#f7f6f2',
          color: '#0e1726',
          padding: '60px 68px',
        }}
      >
        <div style={{ display: 'flex', fontSize: 28, color: '#475569' }}>StockPitches</div>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', fontSize: 34, color: '#64748b' }}>{company?.ticker ?? ticker.toUpperCase()}</div>
          <div style={{ display: 'flex', fontSize: 76, lineHeight: 1.05, letterSpacing: '-0.03em' }}>
            {company?.name ?? 'Stock pitch'}
          </div>
          {call && (
            <div style={{ display: 'flex', marginTop: 18, fontSize: 32, color: '#475569' }}>
              {`${call.direction === 'long' ? 'Long' : 'Short'} call by ${call.authorFirm}, ${formatDay(call.publishedAt)}`}
            </div>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', borderTop: '2px solid #d3cec1', paddingTop: 28 }}>
          {alpha !== null && alpha !== undefined ? (
            <>
              <div style={{ display: 'flex', fontSize: 72, color: alpha >= 0 ? '#0e6f55' : '#be123c' }}>{formatSignedPct(alpha)}</div>
              <div style={{ display: 'flex', marginLeft: 22, fontSize: 30, color: '#475569' }}>
                {`against ${call!.benchmarkTicker} since the pitch`}
              </div>
            </>
          ) : (
            <div style={{ display: 'flex', fontSize: 34, color: '#475569' }}>Every stock pitch, scored</div>
          )}
        </div>
      </div>
    ),
    size
  );
}
