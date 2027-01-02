import { insiderGroups } from '@/engine/insider-groups';
import { getMarketBuys } from '@/lib/deeper';
import { MARKET_ALERT_USD, type MarketGroup } from '@/lib/inbox';
import { pageOf } from '@/lib/outside';
import type { Portfolio } from '@/lib/portfolio';

let groups: MarketGroup[] | null = null;

/** Newest first. A company without a page on the site is left out, because there is nothing to open. */
export const getMarketGroups = (): MarketGroup[] =>
  (groups ??= insiderGroups(getMarketBuys(), MARKET_ALERT_USD).flatMap((g) => {
    const page = pageOf(g.ticker);
    return page ? [{ ...g, companyName: page.name, companySlug: page.slug }] : [];
  }));

/** For the inbox: nothing unless the reader asked, and up to a day for readers who see changes later. */
export const groupsFor = (portfolio: Pick<Portfolio, 'marketInsiders'>, until = '9999'): MarketGroup[] =>
  portfolio.marketInsiders ? getMarketGroups().filter((g) => g.alert !== null && g.alert.known <= until) : [];
