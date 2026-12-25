import crypto from 'node:crypto';
import type { InsiderTrade } from '@/lib/types';

const SEC_HEADERS = {
  'User-Agent':
    process.env.SEC_USER_AGENT ||
    'StockPitches.com Research Engine (research@stockpitches.com)',
  Accept: 'application/xml,text/xml,application/json',
};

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

/**
 * Fetches recent open-market SEC Form 4 insider buys & sells directly from SEC EDGAR.
 * Free, public-domain, commercially cleared.
 */
export async function fetchRecentForm4Trades(
  cik: string,
  companyId: string,
  recentSubmissions?: {
    form?: string[];
    filingDate?: string[];
    accessionNumber?: string[];
    primaryDocument?: string[];
  },
  maxFilingsToInspect = 8
): Promise<InsiderTrade[]> {
  const padded = cik.replace(/^0+/, '').padStart(10, '0');
  const cikNum = Number(padded);

  let recent = recentSubmissions;
  if (!recent) {
    try {
      const res = await fetch(`https://data.sec.gov/submissions/CIK${padded}.json`, {
        headers: SEC_HEADERS,
        cache: 'no-store',
      });
      if (!res.ok) return [];
      const data = await res.json();
      recent = data?.filings?.recent;
    } catch {
      return [];
    }
  }

  if (!recent?.form?.length || !recent.accessionNumber || !recent.primaryDocument) {
    return [];
  }

  const form4Candidates: { accRaw: string; accClean: string; xmlFile: string; htmlUrl: string }[] = [];
  for (let i = 0; i < Math.min(80, recent.form.length) && form4Candidates.length < maxFilingsToInspect; i++) {
    if (recent.form[i] !== '4') continue;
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
  for (const cand of form4Candidates) {
    try {
      const xmlUrl = `https://www.sec.gov/Archives/edgar/data/${cikNum}/${cand.accClean}/${cand.xmlFile}`;
      const res = await fetch(xmlUrl, { headers: SEC_HEADERS, cache: 'no-store' });
      if (!res.ok) continue;
      const xml = await res.text();
      const parsed = parseForm4Xml(xml, companyId, cand.accRaw, cand.htmlUrl);
      allTrades.push(...parsed);
      // Polite pause for SEC EDGAR rate limits
      await new Promise((r) => setTimeout(r, 110));
    } catch {
      // Skip malformed/unreachable filing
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

  return Array.from(aggregated.values())
    .sort((a, b) => b.transactionDate.localeCompare(a.transactionDate) || b.valueUsd - a.valueUsd)
    .slice(0, 8);
}
