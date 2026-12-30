const HTML_TAG = /<(?:\/?[a-z]|!--)[^>]*>/gi;
/** Excerpts are cut to length, sometimes in the middle of a tag. */
const CUT_TAG = /<\/?[a-z][^>]*$/i;

function decodeCodePoint(code: number): string {
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
}

/** Plain text from a feed description. */
export function stripHtml(html: string): string {
  return html
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(HTML_TAG, ' ')
    .replace(/&(amp;)+/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => decodeCodePoint(parseInt(code, 16)))
    .replace(/&#(\d+);/g, (_, code) => decodeCodePoint(Number(code)))
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    // Many feeds escape their markup, so the tags only appear once the entities are decoded.
    .replace(HTML_TAG, ' ')
    .replace(CUT_TAG, '')
    .replace(/\s+/g, ' ')
    .trim();
}
