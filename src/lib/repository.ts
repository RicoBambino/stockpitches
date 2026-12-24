import fs from 'node:fs';
import path from 'node:path';
import {
  SEED_AUTHORS,
  SEED_COMPANIES,
  SEED_ENGINE_RUNS,
  SEED_PITCHES,
} from '@/data/seed-data';
import type { Author, Company, EngineRun, EngineStore, Pitch, ScreenerFilters } from '@/lib/types';
import { recomputeAllMetrics } from '@/engine/scorer';

const STORE_PATH = path.join(process.cwd(), 'data', 'engine-store.json');

let memoryStore: EngineStore | null = null;

function buildDefaultStore(): EngineStore {
  const computed = recomputeAllMetrics(SEED_COMPANIES, SEED_AUTHORS, SEED_PITCHES);
  return {
    companies: computed.companies,
    authors: computed.authors,
    pitches: computed.pitches,
    engineRuns: [...SEED_ENGINE_RUNS],
    lastUpdatedAt: SEED_ENGINE_RUNS[0]?.completedAt || new Date().toISOString(),
  };
}

export function loadEngineStore(): EngineStore {
  if (memoryStore) return memoryStore;
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as EngineStore;
      if (parsed?.companies?.length && parsed?.pitches?.length) {
        memoryStore = parsed;
        return parsed;
      }
    }
  } catch {
    // Fall back to computed seed store
  }
  memoryStore = buildDefaultStore();
  return memoryStore;
}

export function saveEngineStore(store: EngineStore): void {
  memoryStore = store;
  try {
    const dir = path.dirname(STORE_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), 'utf-8');
  } catch {
    // Read-only serverless filesystems (like Vercel runtime) keep memoryStore updated cleanly
  }
}

export function getAllCompanies(filters: ScreenerFilters = {}): Company[] {
  const store = loadEngineStore();
  let list = [...store.companies];

  if (filters.q && filters.q.trim()) {
    const q = filters.q.trim().toLowerCase();
    list = list.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.ticker.toLowerCase().includes(q) ||
        c.sector.toLowerCase().includes(q) ||
        c.industry.toLowerCase().includes(q) ||
        c.country.toLowerCase().includes(q) ||
        c.themes.some((t) => t.toLowerCase().includes(q))
    );
  }

  if (filters.country && filters.country !== 'all') {
    list = list.filter(
      (c) => c.countrySlug === filters.country || c.country === filters.country
    );
  }

  if (filters.sector && filters.sector !== 'all') {
    list = list.filter(
      (c) => c.sectorSlug === filters.sector || c.sector === filters.sector
    );
  }

  if (filters.theme && filters.theme !== 'all') {
    list = list.filter((c) => c.themes.includes(filters.theme!));
  }

  if (filters.stance && filters.stance !== 'all') {
    if (filters.stance === 'long') {
      list = list.filter((c) => c.longCount > 0 && c.shortCount === 0);
    } else if (filters.stance === 'short') {
      list = list.filter((c) => c.shortCount > 0);
    } else if (filters.stance === 'debate') {
      list = list.filter((c) => c.longCount > 0 && c.shortCount > 0);
    }
  }

  switch (filters.sort) {
    case 'pitches':
      list.sort((a, b) => b.pitchCount - a.pitchCount || b.convictionScore - a.convictionScore);
      break;
    case 'alpha':
      list.sort((a, b) => b.avgAlphaPct - a.avgAlphaPct);
      break;
    case 'latest':
      list.sort(
        (a, b) =>
          new Date(b.latestPitchAt).getTime() - new Date(a.latestPitchAt).getTime()
      );
      break;
    case 'az':
      list.sort((a, b) => a.name.localeCompare(b.name));
      break;
    case 'conviction':
    default:
      list.sort((a, b) => b.convictionScore - a.convictionScore);
      break;
  }

  return list;
}

export function getCompanyBySlugOrTicker(slugOrTicker: string): Company | null {
  const store = loadEngineStore();
  const normalized = decodeURIComponent(slugOrTicker).toLowerCase();
  return (
    store.companies.find(
      (c) =>
        c.slug.toLowerCase() === normalized ||
        c.ticker.toLowerCase() === normalized
    ) ?? null
  );
}

export function getPitchesForCompany(companyId: string): Pitch[] {
  const store = loadEngineStore();
  return store.pitches
    .filter((p) => p.companyId === companyId)
    .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());
}

export function getAllPitches(): Pitch[] {
  return loadEngineStore().pitches;
}

export function getAllAuthors(): Author[] {
  return loadEngineStore().authors;
}

export function getAuthorBySlug(slug: string): Author | null {
  const normalized = decodeURIComponent(slug).toLowerCase();
  return loadEngineStore().authors.find((a) => a.slug.toLowerCase() === normalized) ?? null;
}

export function getPitchesForAuthor(authorId: string): Pitch[] {
  return loadEngineStore().pitches.filter((p) => p.authorId === authorId);
}

export function getEngineRuns(): EngineRun[] {
  return loadEngineStore().engineRuns;
}

export function getTaxonomyFacets() {
  const store = loadEngineStore();
  const countries = new Map<string, { name: string; slug: string; code: string; count: number; pitches: number }>();
  const sectors = new Map<string, { name: string; slug: string; count: number; pitches: number }>();
  const themes = new Map<string, { slug: string; count: number }>();

  for (const co of store.companies) {
    const c = countries.get(co.countrySlug) ?? {
      name: co.country,
      slug: co.countrySlug,
      code: co.countryCode,
      count: 0,
      pitches: 0,
    };
    c.count += 1;
    c.pitches += co.pitchCount;
    countries.set(co.countrySlug, c);

    const s = sectors.get(co.sectorSlug) ?? {
      name: co.sector,
      slug: co.sectorSlug,
      count: 0,
      pitches: 0,
    };
    s.count += 1;
    s.pitches += co.pitchCount;
    sectors.set(co.sectorSlug, s);

    for (const theme of co.themes) {
      const t = themes.get(theme) ?? { slug: theme, count: 0 };
      t.count += 1;
      themes.set(theme, t);
    }
  }

  return {
    countries: [...countries.values()].sort((a, b) => b.count - a.count),
    sectors: [...sectors.values()].sort((a, b) => b.count - a.count),
    themes: [...themes.values()].sort((a, b) => b.count - a.count),
  };
}

export function getPlatformStats() {
  const store = loadEngineStore();
  const totalCompanies = store.companies.length;
  const totalPitches = store.pitches.length;
  const totalAuthors = store.authors.length;
  const avgAlpha =
    totalPitches > 0
      ? Math.round(
          (store.pitches.reduce((s, p) => s + p.alphaPct, 0) / totalPitches) * 10
        ) / 10
      : 0;
  const strongConvictionCount = store.companies.filter(
    (c) => c.verdict === 'Strong Conviction'
  ).length;

  return {
    totalCompanies,
    totalPitches,
    totalAuthors,
    avgAlpha,
    strongConvictionCount,
    lastUpdatedAt: store.lastUpdatedAt,
    latestRun: store.engineRuns[0] ?? null,
  };
}
