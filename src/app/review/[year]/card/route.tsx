import { ImageResponse } from 'next/og';
import { yearHeadline } from '@/engine/year-review';
import { formatDay, formatSignedPct } from '@/lib/format';
import { getYearReview } from '@/lib/repository';

const INK = '#0e1726';
const MUTED = '#475569';

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', marginRight: 60 }}>
      <div style={{ display: 'flex', fontSize: 23, color: MUTED }}>{label}</div>
      <div style={{ display: 'flex', fontSize: 42 }}>{value}</div>
    </div>
  );
}

/** The year as a picture to share. */
export async function GET(_req: Request, { params }: { params: Promise<{ year: string }> }) {
  const review = getYearReview((await params).year);
  if (!review) return new Response('Not found', { status: 404 });
  const best = review.best[0];
  const worst = review.worst[0];
  return new ImageResponse(
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        width: '100%',
        height: '100%',
        padding: '48px 60px 40px',
        background: '#f7f6f2',
        color: INK,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 28 }}>
        <div style={{ display: 'flex' }}>{review.year} in stock pitches</div>
        <div style={{ display: 'flex', color: MUTED }}>StockPitches.com</div>
      </div>
      <div style={{ display: 'flex', width: 960, fontSize: 82, lineHeight: 1.05, letterSpacing: -3 }}>{yearHeadline(review)}</div>
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex' }}>
          <Figure label="Calls" value={String(review.calls)} />
          <Figure label="Beat the index" value={`${review.aheadPct}%`} />
          {best && <Figure label={`Best, ${best.call.ticker}`} value={formatSignedPct(best.alphaPct)} />}
          {worst && <Figure label={`Worst, ${worst.call.ticker}`} value={formatSignedPct(worst.alphaPct)} />}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', fontSize: 21, color: MUTED }}>
          <div style={{ display: 'flex' }}>To {formatDay(review.until)}</div>
          <div style={{ display: 'flex' }}>Losing calls stay on the page</div>
        </div>
      </div>
    </div>,
    { width: 1200, height: 630, headers: { 'Cache-Control': 'public, max-age=3600, s-maxage=21600' } }
  );
}
