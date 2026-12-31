const HTML_TAG = /<(?:\/?[a-z]|!--)[^>]*>/gi;
/** Excerpts are cut to length, sometimes in the middle of a tag. */
const CUT_TAG = /<\/?[a-z][^>]*$/i;

/** Letters with an accent are written as the letter and the name of the accent: "&eacute;", "&Ouml;". */
const ACCENTS: Record<string, string> = { grave: '\u0300', acute: '\u0301', circ: '\u0302', tilde: '\u0303', uml: '\u0308', ring: '\u030a', cedil: '\u0327', caron: '\u030c' };
const NAMED: Record<string, string> = {
  ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', sbquo: '‚', ldquo: '“', rdquo: '”', bdquo: '„', hellip: '…', bull: '•', middot: '·',
  euro: '€', pound: '£', yen: '¥', cent: '¢', copy: '©', reg: '®', trade: '™', sect: '§', deg: '°', times: '×', frac12: '½',
  ensp: ' ', emsp: ' ', thinsp: ' ', shy: '', zwnj: '', zwj: '', oslash: 'ø', Oslash: 'Ø', aelig: 'æ', AElig: 'Æ', szlig: 'ß', laquo: '«', raquo: '»',
};
const decodeNamed = (text: string) =>
  text
    .replace(/&([A-Za-z])(grave|acute|circ|tilde|uml|ring|cedil|caron);/g, (_, letter: string, accent: string) => (letter + ACCENTS[accent]).normalize('NFC'))
    .replace(/&([A-Za-z]+\d*);/g, (whole, name: string) => NAMED[name] ?? whole);

function decodeCodePoint(code: number): string {
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
}

/** Nothing after the last `end` can match, and looking there again from every opening would take forever on a long text. */
const upTo = (text: string, end: string, change: (part: string) => string): string => {
  const cut = text.lastIndexOf(end) + 1;
  return cut ? change(text.slice(0, cut + end.length - 1)) + text.slice(cut + end.length - 1) : text;
};
const withoutTags = (html: string) => upTo(html, '>', (part) => part.replace(HTML_TAG, ' '));

/** Every tag of one kind, such as `<link ...>`. */
export const tagsIn = (html: string, name: string): string[] => html.slice(0, html.lastIndexOf('>') + 1).match(new RegExp(`<${name}\\b[^>]*>`, 'gi')) ?? [];

/** Plain text from a feed description. */
export function stripHtml(html: string): string {
  const text = withoutTags(upTo(decodeNamed(html), ']]>', (part) => part.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')))
    .replace(/&(amp;)+/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => decodeCodePoint(parseInt(code, 16)))
    .replace(/&#(\d+);/g, (_, code) => decodeCodePoint(Number(code)))
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"');
  // Many feeds escape their markup, so the tags only appear once the entities are decoded.
  return withoutTags(text).replace(CUT_TAG, '').replace(/\s+/g, ' ').trim();
}
