import type { MetadataRoute } from 'next';
import { getAllAuthors, getAllCompanies, getPlatformStats, getTaxonomyFacets } from '@/lib/repository';
import { SITE_URL, THEME_DESCRIPTIONS } from '@/lib/format';

export default function sitemap(): MetadataRoute.Sitemap {
  const companies = getAllCompanies();
  const authors = getAllAuthors();
  const facets = getTaxonomyFacets();
  const stats = getPlatformStats();
  const now = new Date(stats.lastUpdatedAt);

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: SITE_URL, lastModified: now, changeFrequency: 'hourly', priority: 1.0 },
    { url: `${SITE_URL}/best-stocks`, lastModified: now, changeFrequency: 'hourly', priority: 0.95 },
    { url: `${SITE_URL}/authors`, lastModified: now, changeFrequency: 'daily', priority: 0.85 },
    { url: `${SITE_URL}/methodology`, lastModified: now, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${SITE_URL}/corrections`, lastModified: now, changeFrequency: 'weekly', priority: 0.7 },
    { url: `${SITE_URL}/engine`, lastModified: now, changeFrequency: 'daily', priority: 0.75 },
    { url: `${SITE_URL}/pricing`, lastModified: now, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${SITE_URL}/terms`, lastModified: now, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${SITE_URL}/privacy`, lastModified: now, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${SITE_URL}/disclaimer`, lastModified: now, changeFrequency: 'yearly', priority: 0.3 },
  ];

  const stockRoutes: MetadataRoute.Sitemap = companies.map((co) => ({
    url: `${SITE_URL}/stocks/${co.slug}`,
    lastModified: new Date(co.updatedAt),
    changeFrequency: 'daily',
    priority: 0.9,
  }));

  const authorRoutes: MetadataRoute.Sitemap = authors.map((a) => ({
    url: `${SITE_URL}/authors/${a.slug}`,
    lastModified: now,
    changeFrequency: 'weekly',
    priority: 0.75,
  }));

  const sectorRoutes: MetadataRoute.Sitemap = facets.sectors.map((s) => ({
    url: `${SITE_URL}/sectors/${s.slug}`,
    lastModified: now,
    changeFrequency: 'weekly',
    priority: 0.8,
  }));

  const countryRoutes: MetadataRoute.Sitemap = facets.countries.map((c) => ({
    url: `${SITE_URL}/countries/${c.slug}`,
    lastModified: now,
    changeFrequency: 'weekly',
    priority: 0.8,
  }));

  const themeRoutes: MetadataRoute.Sitemap = Object.keys(THEME_DESCRIPTIONS).map((slug) => ({
    url: `${SITE_URL}/themes/${slug}`,
    lastModified: now,
    changeFrequency: 'weekly',
    priority: 0.8,
  }));

  return [
    ...staticRoutes,
    ...stockRoutes,
    ...authorRoutes,
    ...sectorRoutes,
    ...countryRoutes,
    ...themeRoutes,
  ];
}
