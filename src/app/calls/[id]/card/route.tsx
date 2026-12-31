import { ImageResponse } from 'next/og';
import { formatDay, formatSignedPct } from '@/lib/format';
import { verdict } from '@/lib/receipt';
import { getCallById } from '@/lib/repository';
import { chartRange } from '@/lib/series';

const INK = '#0e1726';
const MUTED = '#475569';
const STOCK = '#0f7a5c';
const INDEX = '#d97706';
const CHART = { width: 500, height: 250 };

const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

/** Two paths on one scale, plus the line where nothing was gained or lost. */
function lines(stock: number[], index: number[]) {
  const all = [...stock, ...index, 0];
  const min = Math.min(...all);
  const span = Math.max(...all) - min || 1;
  const x = (i: number) => 4 + (i / (stock.length - 1)) * (CHART.width - 8);
  const y = (v: number) => 6 + (1 - (v - min) / span) * (CHART.height - 12);
  const path = (values: number[]) => values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('');
  return { stock: path(stock), index: path(index), zero: `M0 ${y(0).toFixed(1)}L${CHART.width} ${y(0).toFixed(1)}` };
}

function Figure({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', marginRight: 54 }}>
      <div style={{ display: 'flex', alignItems: 'center', fontSize: 23, color: MUTED }}>
        {color && <div style={{ width: 22, height: 5, marginRight: 10, borderRadius: 3, background: color }} />}
        {label}
      </div>
      <div style={{ display: 'flex', fontSize: 40, color: INK }}>{value}</div>
    </div>
  );
}

/** The picture people share. Winning and losing calls get exactly the same design. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const call = getCallById((await params).id);
  if (!call) return new Response('Not found', { status: 404 });
  const scored = call.returnPct !== null;
  const range = call.entryDate ? chartRange(call.ticker, call.benchmarkTicker, call.entryDate) : null;
  const drawn = range && lines(range.stock, range.benchmark);

  return new ImageResponse(
    (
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
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', fontSize: 30 }}>
            <div style={{ display: 'flex', padding: '5px 16px', marginRight: 18, borderRadius: 9, background: INK, color: '#ffffff' }}>
              {call.ticker}
            </div>
            {call.companyName === call.ticker ? '' : clip(call.companyName, 34)}
          </div>
          <div style={{ display: 'flex', fontSize: 25, color: MUTED }}>StockPitches.com</div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', flexDirection: 'column', width: drawn ? 540 : 1080 }}>
            <div style={{ display: 'flex', fontSize: 27, color: MUTED }}>
              {clip(`${call.authorFirm} went ${call.direction}`, 38)}
            </div>
            <div style={{ display: 'flex', fontSize: 27, color: MUTED }}>on {formatDay(call.publishedAt)}</div>
            <div style={{ display: 'flex', marginTop: 14, fontSize: 66, lineHeight: 1.08, letterSpacing: -2 }}>{verdict(call)}</div>
          </div>
          {drawn && (
            <svg width={CHART.width} height={CHART.height} viewBox={`0 0 ${CHART.width} ${CHART.height}`}>
              <path d={drawn.zero} stroke="#d3cec1" strokeWidth={2} fill="none" />
              <path d={drawn.index} stroke={INDEX} strokeWidth={4} fill="none" strokeLinejoin="round" />
              <path d={drawn.stock} stroke={STOCK} strokeWidth={5} fill="none" strokeLinejoin="round" />
            </svg>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex' }}>
            {scored ? (
              <>
                <Figure label={`${call.ticker} since then`} value={formatSignedPct(call.priceVsEntryPct)} color={STOCK} />
                <Figure label={call.benchmarkTicker} value={formatSignedPct(call.benchmarkPct)} color={INDEX} />
                <Figure label="Trading days" value={String(call.sessionsOpen)} />
              </>
            ) : (
              <Figure label="Entry price" value="Not confirmed" />
            )}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', fontSize: 21, color: MUTED }}>
            <div style={{ display: 'flex' }}>From the next market open{call.lastDate ? ` to ${formatDay(call.lastDate)}` : ''}</div>
            <div style={{ display: 'flex' }}>Losing calls stay on the page</div>
          </div>
        </div>
      </div>
    ),
    { width: 1200, height: 630, headers: { 'Cache-Control': 'public, max-age=3600, s-maxage=21600' } }
  );
}
