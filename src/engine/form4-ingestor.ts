import crypto from 'node:crypto';
import { secFetch } from '@/engine/sec-universe';
import type { InsiderTrade } from '@/lib/types';

/** The `filings.recent` block of an EDGAR submissions file: parallel arrays, newest first. */
export interface RecentSubmissions {
  form?: string[];
  filingDate?: string[];
  accessionNumber?: string[];
  primaryDocument?: string[];
  primaryDocDescription?: string[];
  isXBRL?: number[];
  /** The numbered headings of each 8-K, such as "2.02,9.01". */
  items?: string[];
}

function decodeXmlEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .trim();
}

function extractTag(xml: string, tag: string): string | null {
  const outer = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i'));
  if (!outer) return null;
  const inner = outer[1];
  const valMatch = inner.match(/<value[^>]*>([\s\S]*?)<\/value>/i);
  const raw = valMatch ? valMatch[1] : inner.replace(/<[^>]+>/g, '');
  const cleaned = decodeXmlEntities(raw);
  return cleaned.length > 0 ? cleaned : null;
}

function deterministicUuid(seed: string): string {
  const hash = crypto.createHash('sha256').update(seed).digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

/**
 * Pure, unit-testable SEC Form 4 XML parser.
 * Extracts open-market purchases (`P`) and sales (`S`) — ignores noise like tax withholdings (`F`) or grants (`A`).
 */
export function parseForm4Xml(
  xml: string,
  companyId: string,
  accessionNumber: string,
  filingUrl: string
): InsiderTrade[] {
  const ownerName = extractTag(xml, 'rptOwnerName') || 'Reporting Insider';
  const officerTitle = extractTag(xml, 'officerTitle');
  const isDirector = extractTag(xml, 'isDirector') === '1' || extractTag(xml, 'isDirector')?.toLowerCase() === 'true';
  const isTenPct = extractTag(xml, 'isTenPercentOwner') === '1' || extractTag(xml, 'isTenPercentOwner')?.toLowerCase() === 'true';

  const role =
    officerTitle ||
    (isTenPct ? '10% Owner' : isDirector ? 'Director' : 'Insider');

  const txBlocks = xml.match(/<nonDerivativeTransaction>[\s\S]*?<\/nonDerivativeTransaction>/gi) ?? [];
  const trades: InsiderTrade[] = [];

  for (let i = 0; i < txBlocks.length; i++) {
    const block = txBlocks[i];
    const code = (extractTag(block, 'transactionCode') || '').toUpperCase();
    // Strictly open-market Purchase ('P') or Sale ('S')
    if (code !== 'P' && code !== 'S') continue;

    const txDate = extractTag(block, 'transactionDate');
    const sharesRaw = extractTag(block, 'transactionShares');
    const priceRaw = extractTag(block, 'transactionPricePerShare');

    const shares = sharesRaw ? Number(sharesRaw.replace(/,/g, '')) : NaN;
    const price = priceRaw ? Number(priceRaw.replace(/,/g, '')) : NaN;

    if (!txDate || !Number.isFinite(shares) || shares <= 0) continue;
    const validPrice = Number.isFinite(price) && price > 0 ? Number(price.toFixed(2)) : null;
    const valueUsd = validPrice ? Math.round(shares * validPrice) : 0;

    trades.push({
      id: deterministicUuid(`${accessionNumber}:${i}:${code}:${shares}`),
      companyId,
      insiderName: ownerName,
      insiderRole: role,
      transactionDate: txDate.slice(0, 10),
      transactionType: code === 'P' ? 'buy' : 'sell',
      shares: Math.round(shares),
      pricePerShare: validPrice,
      valueUsd,
      filingUrl,
      accessionNumber,
    });
  }

  return trades;
}

/** The SEC files a trade under its owner too, so Berkshire's list also holds what Berkshire bought elsewhere. */
export function isAboutCompany(xml: string, cik: string | number): boolean {
  const issuer = extractTag(xml, 'issuerCik');
  return !issuer || Number(issuer) === Number(cik);
}

/**
 * Fetches recent open-market SEC Form 4 insider buys & sells directly from SEC EDGAR.
 * Free, public-domain, commercially cleared.
 * `known` trades stay unless their own filing was read again, so a filing that fails to load, or
 * that newer filings pushed out of the inspected window, does not erase a trade already on record.
 */
export async function fetchRecentForm4Trades(
  cik: string,
  companyId: string,
  recent: RecentSubmissions,
  known: InsiderTrade[] = [],
  maxFilingsToInspect = 6,
  since = '',
  onFail?: () => void
): Promise<InsiderTrade[]> {
  const cikNum = Number(cik);
  if (!recent.form?.length || !recent.accessionNumber || !recent.primaryDocument) return known;

  const form4Candidates: { accRaw: string; accClean: string; xmlFile: string; htmlUrl: string }[] = [];
  for (let i = 0; i < Math.min(80, recent.form.length) && form4Candidates.length < maxFilingsToInspect; i++) {
    if (recent.form[i] !== '4' || String(recent.filingDate?.[i] ?? '9') < since) continue;
    const accRaw = String(recent.accessionNumber[i]);
    const accClean = accRaw.replace(/-/g, '');
    const primaryDoc = String(recent.primaryDocument[i] || '');
    // Strip XSLT rendering prefix (e.g. `xslF345X05/form4.xml` -> `form4.xml`) to fetch raw XML
    const xmlFile = primaryDoc.includes('/') ? primaryDoc.split('/').pop()! : primaryDoc;
    if (!xmlFile.toLowerCase().endsWith('.xml')) continue;
    form4Candidates.push({
      accRaw,
      accClean,
      xmlFile,
      htmlUrl: `https://www.sec.gov/Archives/edgar/data/${cikNum}/${accClean}/${primaryDoc}`,
    });
  }

  const allTrades: InsiderTrade[] = [];
  const read = new Set<string>();
  for (const cand of form4Candidates) {
    try {
      const xmlUrl = `https://www.sec.gov/Archives/edgar/data/${cikNum}/${cand.accClean}/${cand.xmlFile}`;
      const res = await secFetch(xmlUrl).catch(() => null);
      if (!res?.ok) {
        if (res?.status !== 404) onFail?.();
        continue;
      }
      const xml = await res.text();
      if (isAboutCompany(xml, cikNum)) allTrades.push(...parseForm4Xml(xml, companyId, cand.accRaw, cand.htmlUrl));
      read.add(cand.accRaw);
    } catch {
      // Skip a malformed filing. Asking again would bring the same one.
    }
  }

  // Collapse multiple fills on the same filing + type + date for readability, keep top 8 most recent
  const aggregated = new Map<string, InsiderTrade>();
  for (const t of allTrades) {
    const key = `${t.accessionNumber}:${t.transactionType}:${t.transactionDate}`;
    const existing = aggregated.get(key);
    if (!existing) {
      aggregated.set(key, { ...t });
    } else {
      const totalShares = existing.shares + t.shares;
      const totalVal = existing.valueUsd + t.valueUsd;
      existing.shares = totalShares;
      existing.valueUsd = totalVal;
      existing.pricePerShare = totalShares > 0 && totalVal > 0 ? Number((totalVal / totalShares).toFixed(2)) : existing.pricePerShare;
    }
  }

  return [...aggregated.values(), ...known.filter((t) => !read.has(t.accessionNumber))]
    .sort((a, b) => b.transactionDate.localeCompare(a.transactionDate) || b.valueUsd - a.valueUsd)
    .slice(0, 8);
}
