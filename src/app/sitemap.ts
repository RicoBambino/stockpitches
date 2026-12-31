import type { MetadataRoute } from 'next';
import { getAllAuthors, getAllCompanies, getCalls, getLiveStore, getReviewYears, getTaxonomyFacets } from '@/lib/repository';
import { SITE_URL } from '@/lib/format';

const DAILY = [
  '',
  '/setups',
  '/setups/record',
  '/authors',
  '/simulator',
  '/signals',
  '/shorts',
  '/insiders',
  '/dividends',
  '/brief',
  '/screener',
  '/map',
  '/valuation',
  '/timing',
  '/calendar',
  '/results',
];
const STATIC = [
  '/start',
  '/check',
  '/replay',
  '/compare',
  '/authors/compare',
  '/authors/desk',
  '/portfolio',
  '/pricing',
  '/methodology',
  '/corrections',
  '/engine',
  '/disclaimer',
  '/terms',
  '/privacy',
];

export default function sitemap(): MetadataRoute.Sitemap {
  const updated = new Date(getLiveStore().lastUpdatedAt);
  const facets = getTaxonomyFacets();
  const entry = (path: string, priority: number, changeFrequency: 'daily' | 'weekly' | 'monthly' = 'daily') => ({
    url: `${SITE_URL}${path}`,
    lastModified: updated,
    changeFrequency,
    priority,
  });
  return [
    ...DAILY.map((p) => entry(p, p ? 0.9 : 1)),
    ...STATIC.map((p) => entry(p, 0.5, 'monthly')),
    ...getReviewYears().map((y) => entry(`/review/${y}`, 0.7, 'weekly')),
    ...getAllCompanies().map((c) => entry(`/stocks/${c.slug}`, 0.8)),
    ...getCalls().map((c) => entry(`/calls/${c.id}`, 0.5, 'weekly')),
    ...getAllAuthors().map((a) => entry(`/authors/${a.slug}`, 0.7, 'weekly')),
    ...facets.sectors.map((s) => entry(`/sectors/${s.slug}`, 0.6, 'weekly')),
    ...facets.countries.map((c) => entry(`/countries/${c.slug}`, 0.4, 'weekly')),
    // Only themes that have something on them.
    ...facets.themes.map((t) => entry(`/themes/${t.slug}`, 0.5, 'weekly')),
  ];
}
