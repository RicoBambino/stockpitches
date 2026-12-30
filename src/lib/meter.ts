import crypto from 'node:crypto';
import { FREE_LIMITS } from '@/lib/plans';

export const METER_COOKIE_NAME = 'sp_dossier_meter';
export const FREE_METER_LIMIT = FREE_LIMITS.dossiers;

/**
 * Permanent full-access showcase dossiers so first-time visitors and search engines
 * can inspect complete Decision Dossiers (1 Intact/Growth case + 1 Broken Thesis case)
 * before hitting the metered paywall.
 */
export const FEATURED_SHOWCASE_SLUGS = new Set(['tpb', 'snda']);

export type DossierAccessMode =
  | 'pro'
  | 'showcase'
  | 'metered_unlocked'
  | 'metered_available'
  | 'paywalled';

export interface DossierAccessState {
  accessMode: DossierAccessMode;
  hasFullAccess: boolean;
  usedFreeReads: number;
  remainingFreeReads: number;
  freeLimit: number;
}

function getMeterSecret(): string {
  return (
    process.env.METER_COOKIE_SECRET ||
    process.env.CRON_SECRET ||
    'stockpitches-meter-signing-key-v2'
  );
}

export function signMeterSlugs(slugs: string[]): string {
  const unique = Array.from(
    new Set(slugs.map((s) => s.toLowerCase().trim()).filter(Boolean))
  ).slice(0, FREE_METER_LIMIT);
  const payload = unique.join(',');
  const sig = crypto
    .createHmac('sha256', getMeterSecret())
    .update(payload)
    .digest('hex')
    .slice(0, 24);
  return `${payload}|${sig}`;
}

export function verifyMeterCookie(rawCookie: string | undefined | null): string[] {
  if (!rawCookie || !rawCookie.includes('|')) return [];
  const lastPipe = rawCookie.lastIndexOf('|');
  const payload = rawCookie.slice(0, lastPipe);
  const sig = rawCookie.slice(lastPipe + 1);
  if (!sig) return [];

  const expected = crypto
    .createHmac('sha256', getMeterSecret())
    .update(payload)
    .digest('hex')
    .slice(0, 24);

  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return [];
  }

  return payload
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .slice(0, FREE_METER_LIMIT);
}

export function evaluateDossierAccess(params: {
  isPro: boolean;
  slug: string;
  unlockedSlugs: string[];
}): DossierAccessState {
  const slug = params.slug.toLowerCase();
  const usedFreeReads = Math.min(FREE_METER_LIMIT, params.unlockedSlugs.length);
  const remainingFreeReads = Math.max(0, FREE_METER_LIMIT - usedFreeReads);

  if (params.isPro) {
    return {
      accessMode: 'pro',
      hasFullAccess: true,
      usedFreeReads,
      remainingFreeReads,
      freeLimit: FREE_METER_LIMIT,
    };
  }

  if (FEATURED_SHOWCASE_SLUGS.has(slug)) {
    return {
      accessMode: 'showcase',
      hasFullAccess: true,
      usedFreeReads,
      remainingFreeReads,
      freeLimit: FREE_METER_LIMIT,
    };
  }

  if (params.unlockedSlugs.includes(slug)) {
    return {
      accessMode: 'metered_unlocked',
      hasFullAccess: true,
      usedFreeReads,
      remainingFreeReads,
      freeLimit: FREE_METER_LIMIT,
    };
  }

  if (remainingFreeReads > 0) {
    return {
      accessMode: 'metered_available',
      hasFullAccess: false,
      usedFreeReads,
      remainingFreeReads,
      freeLimit: FREE_METER_LIMIT,
    };
  }

  return {
    accessMode: 'paywalled',
    hasFullAccess: false,
    usedFreeReads,
    remainingFreeReads: 0,
    freeLimit: FREE_METER_LIMIT,
  };
}
