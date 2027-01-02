import { getAuthorBySlug, getTrackRecord } from '@/lib/repository';
import { formatSignedPct } from '@/lib/format';

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** A live track-record badge that authors can embed. It shows losing records too. */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const author = getAuthorBySlug((await params).slug);
  if (!author) return new Response('Not found', { status: 404 });
  const r = getTrackRecord(author.id);
  const name = escape(author.firm.length > 30 ? `${author.firm.slice(0, 29)}…` : author.firm);
  const line = r.scoredCalls
    ? `${r.scoredCalls} scored ${r.scoredCalls === 1 ? 'call' : 'calls'}, ${Math.round(r.hitRatePct!)}% beat the index`
    : 'No scored calls yet';
  const alpha = r.avgAlphaPct;
  const color = alpha === null ? '#64748b' : alpha >= 0 ? '#0e6f55' : '#be123c';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="76" viewBox="0 0 320 76" role="img" aria-label="${name}: ${line}">
<rect x=".5" y=".5" width="319" height="75" rx="9.5" fill="#fff" stroke="#d3cec1"/>
<g font-family="-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif">
<text x="16" y="27" font-size="14" font-weight="700" fill="#0e1726">${name}</text>
<text x="16" y="45" font-size="11.5" fill="#475569">${line}</text>
<text x="16" y="62" font-size="10.5" fill="#64748b">Tracked by StockPitches</text>
<text x="304" y="42" font-size="20" font-weight="700" fill="${color}" text-anchor="end">${alpha === null ? '' : formatSignedPct(alpha)}</text>
<text x="304" y="58" font-size="10" fill="#64748b" text-anchor="end">${alpha === null ? '' : 'versus index, average'}</text>
</g></svg>`;
  return new Response(svg, {
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, s-maxage=3600',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
    },
  });
}
