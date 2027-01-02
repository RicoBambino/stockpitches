import { DEFAULT_RULES, DIP_OPTIONS, HOLD_OPTIONS, STOP_OPTIONS, type StrategyRules } from '@/engine/simulator';

export const PRESETS: { label: string; rules: StrategyRules }[] = [
  { label: 'Every long call', rules: DEFAULT_RULES },
  { label: 'Every short call', rules: { ...DEFAULT_RULES, direction: 'short' } },
  { label: 'Wait for a 10% dip', rules: { ...DEFAULT_RULES, dipPct: 10 } },
  { label: 'Sell after 3 months', rules: { ...DEFAULT_RULES, holdSessions: 63 } },
];

const pick = <T extends number>(value: unknown, options: readonly T[]): T => {
  const n = Number(value);
  return options.find((o) => o === n) ?? options.find((o) => o === 0)!;
};

/** Unknown or tampered values fall back to the defaults. */
export function parseRules(params: Record<string, string | string[] | undefined>): StrategyRules {
  const one = (key: string) => {
    const v = params[key];
    return typeof v === 'string' && v ? v.slice(0, 80) : null;
  };
  const side = one('side');
  return {
    direction: side === 'short' || side === 'both' ? side : 'long',
    basis: one('basis') === 'stated' ? 'stated' : 'any',
    authorSlug: one('author'),
    sectorSlug: one('sector'),
    holdSessions: pick(one('hold'), HOLD_OPTIONS),
    dipPct: pick(one('dip'), DIP_OPTIONS),
    stopPct: pick(one('stop'), STOP_OPTIONS),
  };
}

/** Canonical query string: defaults are left out, so equal rules always give equal links. */
export function toQuery(r: StrategyRules): string {
  const q = new URLSearchParams();
  if (r.direction !== 'long') q.set('side', r.direction);
  if (r.basis !== 'any') q.set('basis', r.basis);
  if (r.authorSlug) q.set('author', r.authorSlug);
  if (r.sectorSlug) q.set('sector', r.sectorSlug);
  if (r.holdSessions) q.set('hold', String(r.holdSessions));
  if (r.dipPct) q.set('dip', String(r.dipPct));
  if (r.stopPct) q.set('stop', String(r.stopPct));
  return q.size ? `?${q}` : '';
}

export const isPreset = (r: StrategyRules) => PRESETS.some((p) => toQuery(p.rules) === toQuery(r));
