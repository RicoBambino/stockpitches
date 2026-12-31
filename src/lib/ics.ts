import type { CalendarItem } from '@/engine/calendar';
import { SITE_URL } from '@/lib/format';

const escape = (s: string) => s.replace(/([\\;,])/g, '\\$1').replace(/\r?\n/g, '\\n');

/** Lines longer than 75 bytes must be folded, and a fold must not cut a character in half. */
function fold(line: string): string {
  const out: string[] = [];
  let part = '';
  let size = 0;
  for (const ch of line) {
    const bytes = new TextEncoder().encode(ch).length;
    if (size + bytes > (out.length ? 74 : 75)) {
      out.push(part);
      part = '';
      size = 0;
    }
    part += ch;
    size += bytes;
  }
  return [...out, part].join('\r\n ');
}

/** A calendar file any calendar app can open. Every entry lasts all day, because we never know the hour. */
export function toIcs(items: CalendarItem[], now: Date): string {
  const stamp = now.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const day = (date: string, plus = 0) =>
    new Date(Date.parse(`${date}T00:00:00Z`) + plus * 86_400_000).toISOString().slice(0, 10).replace(/-/g, '');
  const events = items.flatMap((i) => [
    'BEGIN:VEVENT',
    `UID:${escape(i.id)}@stockpitches.com`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${day(i.date)}`,
    `DTEND;VALUE=DATE:${day(i.date, 1)}`,
    `SUMMARY:${escape(`${i.ticker}: ${i.title} (estimated date)`)}`,
    `DESCRIPTION:${escape(i.detail)}`,
    `URL:${SITE_URL}/stocks/${i.companySlug}`,
    'TRANSP:TRANSPARENT',
    'END:VEVENT',
  ]);
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//StockPitches//Calendar//EN', 'CALSCALE:GREGORIAN', ...events, 'END:VCALENDAR', '']
    .map(fold)
    .join('\r\n');
}
