import { stripHtml, tagsIn } from '@/lib/html';

/**
 * Feeds come from strangers, so every search here goes through the text once. A pattern that starts over at
 * each opening tag would take minutes on a page that never closes one.
 */
export function feedItems(xml: string): string[] {
  const items: string[] = [];
  const open = /<(item|entry)\b/gi;
  const close = { item: /<\/item>/gi, entry: /<\/entry>/gi };
  for (let m = open.exec(xml); m; m = open.exec(xml)) {
    const end = close[m[1].toLowerCase() as keyof typeof close];
    end.lastIndex = open.lastIndex;
    if (!end.exec(xml)) break;
    items.push(xml.slice(m.index, end.lastIndex));
    open.lastIndex = end.lastIndex;
  }
  return items;
}

export function extractRawTag(block: string, tag: string): string {
  const open = new RegExp(`<${tag}`, 'i').exec(block);
  const start = open ? block.indexOf('>', open.index) + 1 : 0;
  if (!start) return '';
  const close = new RegExp(`</${tag}>`, 'gi');
  close.lastIndex = start;
  const end = close.exec(block);
  return end ? block.slice(start, end.index) : '';
}

export const extractTag = (block: string, tag: string): string => stripHtml(extractRawTag(block, tag));

export function extractLink(block: string): string {
  const textLink = extractTag(block, 'link');
  if (textLink.startsWith('http')) return textLink;
  for (const tag of tagsIn(block, 'link')) {
    const href = tag.match(/href=["'](https?:\/\/[^"']+)["']/i)?.[1];
    if (href) return href;
  }
  return '';
}
