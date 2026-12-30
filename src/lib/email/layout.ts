import { SITE_URL } from '@/lib/format';

export const BRAND = 'StockPitches';

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

/** The site palette. Email clients do not support CSS variables, so the values are repeated here. */
export const EMAIL_COLORS = {
  canvas: '#f7f6f2',
  card: '#ffffff',
  ink: '#0d1520',
  body: '#475569',
  muted: '#64748b',
  line: '#e5e2d9',
  emerald: '#0e6f55',
  crimson: '#be123c',
  amber: '#a16207',
} as const;

const C = EMAIL_COLORS;
const SERIF = "'Instrument Serif', Georgia, 'Times New Roman', serif";
const SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";
const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Every value that reaches an email goes through here. Headlines come from other people's feeds. */
export const esc = (value: string) => value.replace(/[&<>"']/g, (c) => ENTITIES[c]);

/** Only web links, so a feed cannot plant a `javascript:` or `data:` address. */
export const safeHref = (url: string) => esc(/^https?:\/\//i.test(url) ? url : SITE_URL);

/** Headlines can carry line breaks and invisible characters that would garble a subject or a list. */
export const oneLine = (value: string) =>
  value
    .replace(/[\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '')
    .replace(/[\p{Cc}\u2028\u2029]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export const clip = (value: string, max: number) => {
  const clean = oneLine(value);
  return clean.length <= max ? clean : `${clean.slice(0, max - 1).trimEnd()}…`;
};

export const withStop = (value: string) => (/[.!?…]$/.test(value) || !value ? value : `${value}.`);

export const shortDay = (date: string) =>
  new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(date));

export const paragraph = (text: string) =>
  `<p style="margin:0 0 16px;font-family:${SANS};font-size:15px;line-height:1.6;color:${C.body};">${esc(text)}</p>`;

export const sectionTitle = (text: string) =>
  `<h2 style="margin:30px 0 2px;font-family:${SERIF};font-size:22px;line-height:1.2;font-weight:400;color:${C.ink};">${esc(text)}</h2>`;

export const button = (label: string, url: string) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 4px;"><tr><td style="border-radius:6px;background:${C.emerald};"><a href="${safeHref(url)}" style="display:inline-block;padding:13px 22px;font-family:${SANS};font-size:15px;line-height:1;font-weight:600;color:#ffffff;text-decoration:none;">${esc(label)}</a></td></tr></table>`;

export interface EmailRow {
  ticker: string;
  title: string;
  detail: string;
  /** Short line above the title, such as a date. */
  note?: string;
  tone?: 'positive' | 'negative' | 'neutral';
  url: string;
  source?: { label: string; url: string } | null;
}

/** One line of news: the ticker on the left, what happened on the right. */
export function rowsHtml(rows: EmailRow[]): string {
  const cells = rows.map((r) => {
    const accent = r.tone === 'negative' ? C.crimson : r.tone === 'positive' ? C.emerald : C.muted;
    const source = r.source
      ? ` <a href="${safeHref(r.source.url)}" style="color:${C.emerald};text-decoration:underline;white-space:nowrap;">${esc(r.source.label)}</a>`
      : '';
    return `<tr><td width="76" valign="top" style="width:76px;padding:16px 0;border-top:1px solid ${C.line};"><span style="display:inline-block;padding:4px 7px;border-radius:5px;background:${C.ink};color:#ffffff;font-family:${MONO};font-size:12px;line-height:1.2;font-weight:600;">${esc(r.ticker)}</span></td><td valign="top" style="padding:14px 0 16px;border-top:1px solid ${C.line};font-family:${SANS};">${
      r.note ? `<div style="font-size:12.5px;line-height:1.4;color:${accent};font-weight:600;margin-bottom:2px;">${esc(r.note)}</div>` : ''
    }<a href="${safeHref(r.url)}" style="font-size:15.5px;line-height:1.4;font-weight:600;color:${C.ink};text-decoration:none;">${esc(r.title)}</a>${
      r.detail || source
        ? `<div style="margin-top:3px;font-size:14px;line-height:1.5;color:${C.body};">${esc(r.detail)}${source}</div>`
        : ''
    }</td></tr>`;
  });
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:12px;">${cells.join('')}</table>`;
}

export function rowsText(rows: EmailRow[]): string {
  return rows
    .map((r) =>
      [`${r.ticker}: ${r.title}`, [r.note, r.detail].filter(Boolean).join('. '), r.url]
        .filter(Boolean)
        .map((line, i) => (i ? `  ${line}` : `- ${line}`))
        .join('\n')
    )
    .join('\n\n');
}

export interface FooterOptions {
  /** Why this person is getting the email. */
  reason: string;
  unsubscribeUrl?: string;
  postalAddress?: string | null;
}

const DISCLAIMER = 'StockPitches reports what authors, filings and prices say. It is information, not investment advice.';

export function frame(input: {
  subject: string;
  preheader: string;
  heading: string;
  body: string;
  footer: FooterOptions;
}): string {
  const { footer } = input;
  const small = `margin:0 0 8px;font-family:${SANS};font-size:12.5px;line-height:1.6;color:${C.muted};`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light only">
<title>${esc(input.subject)}</title>
<style>
:root{color-scheme:light only}
@media (max-width:480px){.sp-card{padding:26px 20px 24px !important}.sp-outer{padding:18px 10px 28px !important}.sp-heading{font-size:28px !important}}
</style>
</head>
<body style="margin:0;padding:0;background:${C.canvas};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.canvas};">${esc(input.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.canvas}" style="background:${C.canvas};">
<tr><td align="center" class="sp-outer" style="padding:32px 16px 40px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">
<tr><td style="padding:0 4px 16px;">
<a href="${safeHref(SITE_URL)}" style="text-decoration:none;color:${C.ink};font-family:${SANS};font-size:16px;font-weight:700;letter-spacing:-0.02em;"><span style="display:inline-block;width:28px;height:28px;margin-right:9px;border-radius:7px;background:${C.ink};color:#ffffff;font-family:${SERIF};font-size:18px;font-weight:400;line-height:28px;text-align:center;">S</span>${BRAND}</a>
</td></tr>
<tr><td class="sp-card" bgcolor="${C.card}" style="padding:34px 36px 32px;background:${C.card};border:1px solid ${C.line};border-radius:14px;">
<h1 class="sp-heading" style="margin:0 0 12px;font-family:${SERIF};font-size:33px;line-height:1.12;font-weight:400;letter-spacing:-0.01em;color:${C.ink};">${esc(input.heading)}</h1>
${input.body}
</td></tr>
<tr><td style="padding:20px 6px 0;">
<p style="${small}">${esc(footer.reason)}${
    footer.unsubscribeUrl
      ? ` <a href="${safeHref(footer.unsubscribeUrl)}" style="color:${C.muted};text-decoration:underline;">Unsubscribe</a>`
      : ''
  }</p>
<p style="${small}">${esc(DISCLAIMER)}</p>
${footer.postalAddress ? `<p style="${small}">${BRAND}, ${esc(oneLine(footer.postalAddress))}</p>` : ''}
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

export function textFrame(heading: string, parts: string[], footer: FooterOptions): string {
  return [
    heading,
    ...parts,
    '--',
    footer.unsubscribeUrl ? `${footer.reason}\nUnsubscribe: ${footer.unsubscribeUrl}` : footer.reason,
    DISCLAIMER,
    footer.postalAddress ? `${BRAND}, ${oneLine(footer.postalAddress)}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}
