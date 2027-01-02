import { SITE_NAME, SITE_URL } from '@/lib/format';

export interface RssItem {
  /** Never changes for the same news, so a reader app shows it once. */
  id: string;
  title: string;
  detail: string;
  url: string;
  /** YYYY-MM-DD, or null for something that describes how things stand now. */
  date: string | null;
}

const NAMES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };
/** Control characters are not allowed in XML at all, escaped or not. */
const FORBIDDEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g;
const xml = (s: string) => s.replace(FORBIDDEN, '').replace(/[&<>"']/g, (c) => NAMES[c]);
const rfc822 = (iso: string) => new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso).toUTCString();

export function toRss(feed: { title: string; description: string; path: string; self: string; updatedAt: string; items: RssItem[] }): string {
  const items = feed.items.map(
    (i) => `    <item>
      <title>${xml(i.title)}</title>
      <description>${xml(i.detail)}</description>
      <link>${xml(i.url)}</link>
      <guid isPermaLink="false">${xml(i.id)}</guid>${i.date ? `\n      <pubDate>${rfc822(i.date)}</pubDate>` : ''}
    </item>`
  );
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${xml(feed.title)}</title>
    <link>${xml(`${SITE_URL}${feed.path}`)}</link>
    <description>${xml(feed.description)}</description>
    <language>en-us</language>
    <copyright>${SITE_NAME}. Not investment advice.</copyright>
    <lastBuildDate>${rfc822(feed.updatedAt)}</lastBuildDate>
    <atom:link href="${xml(`${SITE_URL}${feed.self}`)}" rel="self" type="application/rss+xml"/>
${items.join('\n')}
  </channel>
</rss>
`;
}

export const rssResponse = (body: string, headers: Record<string, string> = {}) =>
  new Response(body, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8', ...headers } });
