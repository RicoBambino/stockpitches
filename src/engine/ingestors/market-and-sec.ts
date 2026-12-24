import type { Company, Pitch, SecHighlight } from '@/lib/types';
import { YAHOO_SYMBOL_MAP } from '@/engine/sources';

interface YahooChartSeries {
  currentPrice: number;
  changePct: number;
  timestamps: number[];
  closes: number[];
}

async function fetchYahooChart(symbol: string): Promise<YahooChartSeries | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
      symbol
    )}?interval=1mo&range=1y`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; StockPitchesEngine/1.0)',
      },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = await res.json();
    const result = data?.chart?.result?.[0];
    const meta = result?.meta;
    if (!meta?.regularMarketPrice) return null;

    const rawTimestamps: number[] = result?.timestamp ?? [];
    const rawCloses: (number | null)[] = result?.indicators?.quote?.[0]?.close ?? [];
    const timestamps: number[] = [];
    const closes: number[] = [];

    for (let i = 0; i < rawTimestamps.length; i++) {
      const c = rawCloses[i];
      if (typeof c === 'number' && Number.isFinite(c) && c > 0) {
        timestamps.push(rawTimestamps[i] * 1000);
        closes.push(c);
      }
    }

    const price = Number(meta.regularMarketPrice);
    const prevClose = Number(meta.previousClose ?? meta.chartPreviousClose ?? price);
    const changePct = prevClose > 0 ? ((price - prevClose) / prevClose) * 100 : 0;

    return {
      currentPrice: price,
      changePct: Number(changePct.toFixed(2)),
      timestamps,
      closes,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function normalizeLsePrice(price: number, currency: string, yahooSym: string): number {
  if (currency === 'GBP' && yahooSym.endsWith('.L') && price > 500) {
    return Number((price / 100).toFixed(2));
  }
  return Number(price.toFixed(2));
}

function priceAtTimestamp(series: YahooChartSeries, targetMs: number): number {
  if (series.timestamps.length === 0) return series.currentPrice;
  let bestIdx = 0;
  let bestDiff = Math.abs(series.timestamps[0] - targetMs);
  for (let i = 1; i < series.timestamps.length; i++) {
    const diff = Math.abs(series.timestamps[i] - targetMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = i;
    }
  }
  return series.closes[bestIdx] ?? series.currentPrice;
}

async function fetchLatestSecFiling(cik: string): Promise<SecHighlight | null> {
  const paddedCik = cik.replace(/^0+/, '').padStart(10, '0');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  try {
    const url = `https://data.sec.gov/submissions/CIK${paddedCik}.json`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          process.env.SEC_USER_AGENT ||
          'StockPitches.com Research Engine (research@stockpitches.com)',
        Accept: 'application/json',
      },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = await res.json();
    const recent = data?.filings?.recent;
    if (!recent?.form?.length) return null;

    const targetForms = new Set(['10-K', '10-Q', '6-K', 'SC 13D', 'SC 13D/A']);
    for (let i = 0; i < Math.min(25, recent.form.length); i++) {
      const form = String(recent.form[i]);
      if (!targetForms.has(form)) continue;
      const filedAt = String(recent.filingDate[i]);
      const acc = String(recent.accessionNumber[i]).replace(/-/g, '');
      const primaryDoc = String(recent.primaryDocument[i] ?? '');
      const desc = String(recent.primaryDocDescription[i] || `Form ${form} filing`);
      return {
        filingType: `SEC ${form}`,
        filedAt,
        headline: `Official SEC ${form} filed ${filedAt}: ${desc}.`,
        url: `https://www.sec.gov/Archives/edgar/data/${Number(paddedCik)}/${acc}/${primaryDoc}`,
      };
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function refreshMarketAndSecData(
  companies: Company[],
  pitches: Pitch[]
): Promise<{
  companies: Company[];
  pitches: Pitch[];
  pricesUpdated: number;
  secUpdated: number;
  logs: string[];
}> {
  let pricesUpdated = 0;
  let secUpdated = 0;
  const logs: string[] = [];

  // Fetch real S&P 500 (^GSPC) 1-year series for authentic benchmark alpha calculation
  const spSeries = await fetchYahooChart('^GSPC');
  const chartByCompanyId = new Map<string, YahooChartSeries>();

  const refreshedCompanies = await Promise.all(
    companies.map(async (co) => {
      let next = { ...co };

      const yahooSym = YAHOO_SYMBOL_MAP[co.ticker] ?? co.ticker;
      const chart = await fetchYahooChart(yahooSym);
      if (chart && chart.currentPrice > 0) {
        pricesUpdated += 1;
        chartByCompanyId.set(co.id, chart);
        const currentPrice = normalizeLsePrice(chart.currentPrice, co.currency, yahooSym);
        const sparkline =
          chart.closes.length >= 6
            ? chart.closes
                .slice(-12)
                .map((p) => normalizeLsePrice(p, co.currency, yahooSym))
            : [...co.sparkline.slice(1), currentPrice];

        next = {
          ...next,
          currentPrice,
          priceChange1dPct: chart.changePct,
          sparkline,
          updatedAt: new Date().toISOString(),
        };
      }

      if (co.cik) {
        const filing = await fetchLatestSecFiling(co.cik);
        if (filing) {
          secUpdated += 1;
          const exists = next.secHighlights.some(
            (h) => h.filingType === filing.filingType && h.filedAt === filing.filedAt
          );
          if (!exists) {
            next = {
              ...next,
              secHighlights: [filing, ...next.secHighlights].slice(0, 4),
            };
          }
        }
      }

      return next;
    })
  );

  // Align split-adjusted entry prices & S&P 500 benchmark returns from real Yahoo Finance 1Y series
  const companyMap = new Map(refreshedCompanies.map((c) => [c.id, c]));
  const refreshedPitches = pitches.map((pitch) => {
    const co = companyMap.get(pitch.companyId);
    const chart = chartByCompanyId.get(pitch.companyId);
    if (!co || !chart) return pitch;

    const yahooSym = YAHOO_SYMBOL_MAP[co.ticker] ?? co.ticker;
    const pubMs = new Date(pitch.publishedAt).getTime();
    const splitAdjustedEntry = normalizeLsePrice(
      priceAtTimestamp(chart, pubMs),
      co.currency,
      yahooSym
    );

    const spAtPitch = spSeries ? priceAtTimestamp(spSeries, pubMs) : pitch.sp500AtPitch;
    const spNow = spSeries ? spSeries.currentPrice : spAtPitch;
    const spReturnPct =
      spAtPitch > 0 ? Number((((spNow - spAtPitch) / spAtPitch) * 100).toFixed(1)) : pitch.sp500ReturnPct;

    const targetRatio =
      pitch.targetPrice && pitch.priceAtPitch > 0
        ? Math.max(0.55, Math.min(1.85, pitch.targetPrice / pitch.priceAtPitch))
        : null;

    return {
      ...pitch,
      priceAtPitch: splitAdjustedEntry,
      targetPrice: targetRatio ? Number((splitAdjustedEntry * targetRatio).toFixed(2)) : pitch.targetPrice,
      sp500AtPitch: Number(spAtPitch.toFixed(1)),
      sp500ReturnPct: spReturnPct,
    };
  });

  logs.push(
    `Market Data: ${pricesUpdated}/${companies.length} split-adjusted 1Y charts & live quotes refreshed${
      spSeries ? ' (+ live ^GSPC S&P 500 benchmark)' : ''
    }`
  );
  logs.push(`SEC EDGAR: ${secUpdated} issuer filing feeds verified`);

  return {
    companies: refreshedCompanies,
    pitches: refreshedPitches,
    pricesUpdated,
    secUpdated,
    logs,
  };
}
