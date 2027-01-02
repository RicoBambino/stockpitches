export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '') || 'https://stockpitches.com';

export const SITE_NAME = 'StockPitches.com';

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Appends `utm_source=stockpitches.com&utm_medium=referral` to outbound publisher
 * and author links so Substack/blog writers see free referral traffic in their analytics.
 * Leaves SEC EDGAR and internal links untouched.
 */
export function withReferralUtm(rawUrl: string): string {
  if (!rawUrl || !rawUrl.startsWith('http')) return rawUrl;
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    if (host.endsWith('sec.gov') || host.endsWith('stockpitches.com')) {
      return rawUrl;
    }
    if (!parsed.searchParams.has('utm_source')) {
      parsed.searchParams.set('utm_source', 'stockpitches.com');
    }
    if (!parsed.searchParams.has('utm_medium')) {
      parsed.searchParams.set('utm_medium', 'referral');
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

export function formatCurrency(
  value: number,
  currency: string = 'USD',
  decimals = 2
): string {
  const symbols: Record<string, string> = {
    USD: '$',
    GBP: '£',
    GBX: 'p',
    EUR: '€',
    CAD: 'C$',
    JPY: '¥',
    SEK: 'kr',
    PLN: 'zł',
    AUD: 'A$',
  };
  const sym = symbols[currency] ?? `${currency} `;
  if (currency === 'GBX') {
    return `${value.toFixed(0)}p`;
  }
  if (currency === 'SEK' || currency === 'PLN') {
    return `${value.toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })} ${sym}`;
  }
  if (currency === 'JPY') {
    return `¥${Math.round(value).toLocaleString('en-US')}`;
  }
  return `${sym}${value.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function formatMarketCap(marketCapUsdM: number): string {
  if (marketCapUsdM <= 1) return 'n/a';
  if (marketCapUsdM >= 1_000_000) {
    return `$${(marketCapUsdM / 1_000_000).toFixed(2)}T`;
  }
  if (marketCapUsdM >= 1_000) {
    return `$${(marketCapUsdM / 1_000).toFixed(1)}B`;
  }
  return `$${Math.round(marketCapUsdM)}M`;
}

export function formatSignedPct(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(digits)}%`;
}

/** "Nov 25, 2026" for a date or timestamp, always in UTC so server and browser agree. */
export function formatDay(iso: string): string {
  const date = new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

/** The SEC prints many names in capitals. "KILMER HENRY W" reads better as "Kilmer Henry W". */
export function formatPerson(name: string): string {
  if (name !== name.toUpperCase()) return name;
  return name
    .toLowerCase()
    .replace(/(^|[^a-z])([a-z])/g, (_, before: string, letter: string) => before + letter.toUpperCase())
    .replace(/\bMc([a-z])/g, (_, letter: string) => `Mc${letter.toUpperCase()}`)
    .replace(/\b(?:Llc|Lp|Llp|Ii|Iii|Iv)\b/g, (word) => word.toUpperCase());
}

export function formatUsdCompact(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1e9) return `$${(value / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `$${(value / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `$${Math.round(value / 1e3)}K`;
  return `$${Math.round(value)}`;
}

export function formatDateShort(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function formatRelativeDays(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const days = Math.max(0, Math.floor(diffMs / 86_400_000));
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days}d ago`;
  if (days < 30) return `${Math.floor(days / 7)}w ago`;
  if (days < 365) return `${Math.floor(days / 30)}mo ago`;
  return `${(days / 365).toFixed(1)}y ago`;
}

export const THEME_DESCRIPTIONS: Record<string, { label: string; description: string }> = {
  compounders: {
    label: 'Quality Compounders',
    description:
      'High-ROIC businesses with durable competitive moats, recurring cash flows, and long reinvestment runways.',
  },
  'deep-value': {
    label: 'Deep Value',
    description:
      'Stocks trading at steep discounts to intrinsic asset value, normalized earnings power, or sum-of-the-parts.',
  },
  'serial-acquirers': {
    label: 'Serial Acquirers',
    description:
      'Decentralized M&A compounders redeploying free cash flow into niche, high-return vertical businesses.',
  },
  'special-situations': {
    label: 'Special Situations',
    description:
      'Spin-offs, activist 13D campaigns, demutualizations, restructurings, and catalyst-driven mispricings.',
  },
  'global-fintech': {
    label: 'Global Fintech & Payments',
    description:
      'Cross-border payment rails, digital banking platforms, and financial marketplaces taking share from legacy banks.',
  },
  'short-ideas': {
    label: 'Short Ideas',
    description:
      'Contested theses, valuation disconnects, accounting red flags, and high-conviction short-seller research.',
  },
  microcaps: {
    label: 'Small Companies',
    description:
      'Under-followed niche leaders outside major index weights where fundamental research creates an information edge.',
  },
};

/** "deep-value, special-situations" as a reader would say it: "Deep value, special situations". */
export function describeStyles(slugs: string[]): string {
  const text = [...new Set(slugs.map((s) => ({ 'short-ideas-debate': 'short-ideas', 'small-mid-cap-gems': 'small-companies', microcaps: 'small-companies' })[s] ?? s))]
    .slice(0, 2)
    .map((s) => s.replace(/-/g, ' '))
    .join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "1 point", "4.2 points". The sign is left to the words around it. */
export const inPoints = (v: number) => `${Math.abs(v)} ${Math.abs(v) === 1 ? 'point' : 'points'}`;

/** "euros" or "Chinese yuan", for a company that does not report in dollars. */
export const currencyName = (code: string) => {
  const name = new Intl.NumberFormat('en-US', { style: 'currency', currency: code, currencyDisplay: 'name' })
    .formatToParts(2)
    .find((p) => p.type === 'currency')?.value;
  return name ?? code;
};
