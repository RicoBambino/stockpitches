import { publicFeed } from '@/lib/public-feeds';

export function GET() {
  return publicFeed({
    title: 'StockPitches: every new call',
    description: 'New stock pitches and short reports from independent authors, as we list them.',
    path: '/',
    self: '/feed.xml',
    keep: (e) => e.type === 'new_call' || e.type === 'short_report',
  });
}
