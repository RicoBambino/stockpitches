import { createCipheriv, createDecipheriv, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { AdminDb } from '@/lib/billing';
import { addHolding, type ParsedHolding } from '@/lib/holdings';
import { loadReaders, must, PAGE } from '@/lib/readers';

/**
 * Reads what a reader holds at their broker, through SnapTrade. We only ever ask for reading, so no
 * order can be placed with what we store. The reader signs in on SnapTrade's own page, and their broker
 * password never passes through here.
 */
const HOST = 'https://api.snaptrade.com/api/v1';
const WAIT_MS = 15_000;
const MAX_ACCOUNTS = 12;

interface Keys {
  clientId: string;
  consumerKey: string;
  lock: Buffer;
}

/** Null until all three are set, which keeps every trace of brokers off the site. */
export function brokerKeys(): Keys | null {
  const clientId = process.env.SNAPTRADE_CLIENT_ID;
  const consumerKey = process.env.SNAPTRADE_CONSUMER_KEY;
  const lock = Buffer.from(process.env.BROKER_SECRET_KEY ?? '', 'base64');
  return clientId && consumerKey && lock.length === 32 ? { clientId, consumerKey, lock } : null;
}

// ------------------------------------------------------------------------------------------------
// What we store
// ------------------------------------------------------------------------------------------------

/** Locked to one reader: copied to someone else's row, it no longer opens. */
export function seal(secret: string, userId: string, lock: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', lock, iv).setAAD(Buffer.from(userId));
  const body = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return ['v1', iv, cipher.getAuthTag(), body].map((p) => (typeof p === 'string' ? p : p.toString('base64url'))).join('.');
}

export function unseal(sealed: string, userId: string, lock: Buffer): string {
  const [version, iv, tag, body] = sealed.split('.');
  if (version !== 'v1' || !iv || !tag || !body) throw new Error('Unknown format for a stored broker secret');
  const decipher = createDecipheriv('aes-256-gcm', lock, Buffer.from(iv, 'base64url'), { authTagLength: 16 });
  decipher.setAAD(Buffer.from(userId)).setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(body, 'base64url')), decipher.final()]).toString('utf8');
}

// ------------------------------------------------------------------------------------------------
// Talking to SnapTrade
// ------------------------------------------------------------------------------------------------

/** Every key in alphabetical order at every depth, which is what the signature is made over. */
const ordered = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(ordered)
    : value && typeof value === 'object'
      ? Object.fromEntries(
          Object.entries(value)
            .sort(([a], [b]) => (a < b ? -1 : 1))
            .map(([k, v]) => [k, ordered(v)])
        )
      : value;

export const signature = (path: string, query: string, content: object | null, consumerKey: string) =>
  createHmac('sha256', encodeURI(consumerKey))
    .update(JSON.stringify(ordered({ content, path, query })))
    .digest('base64');

export interface ServiceUser {
  id: string;
  secret: string;
}

export class BrokerError extends Error {
  constructor(readonly status: number) {
    // Never the address: it carries the reader's secret.
    super(`The broker service answered ${status}`);
  }
}

async function call(
  keys: Keys,
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  user: Partial<ServiceUser>,
  content: object | null = null
): Promise<unknown> {
  const params = new URLSearchParams({ clientId: keys.clientId });
  if (user.id) params.set('userId', user.id);
  if (user.secret) params.set('userSecret', user.secret);
  params.set('timestamp', String(Math.floor(Date.now() / 1000)));
  const query = params.toString();
  const res = await fetch(`${process.env.SNAPTRADE_API_URL ?? HOST}${path}?${query}`, {
    method,
    cache: 'no-store',
    signal: AbortSignal.timeout(WAIT_MS),
    headers: {
      Accept: 'application/json',
      Signature: signature(path, query, content, keys.consumerKey),
      ...(content ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(content ? { body: JSON.stringify(content) } : {}),
  });
  if (!res.ok) throw new BrokerError(res.status);
  return res.json();
}

const Registered = z.object({ userId: z.string(), userSecret: z.string().min(1) });
const LoginPage = z.object({ redirectURI: z.url() });
const Accounts = z.array(
  z.object({
    id: z.string(),
    sync_status: z
      .object({
        holdings: z
          .object({ initial_sync_completed: z.boolean().nullish(), holdings_unavailable: z.boolean().nullish() })
          .nullish(),
      })
      .nullish(),
  })
);
const amount = z.union([z.string(), z.number()]).nullish();
const Positions = z.object({
  results: z.array(
    z.object({
      instrument: z.object({ kind: z.string(), symbol: z.string().nullish(), currency: z.string().nullish() }),
      units: amount,
      cost_basis: amount,
      cash_equivalent: z.boolean().nullish(),
    })
  ),
});
export type BrokerPosition = z.infer<typeof Positions>['results'][number];

/** A name made up here. It says nothing about who the reader is. */
export async function registerUser(keys: Keys): Promise<ServiceUser> {
  const { userId, userSecret } = Registered.parse(
    await call(keys, 'POST', '/snapTrade/registerUser', {}, { userId: randomUUID() })
  );
  return { id: userId, secret: userSecret };
}

/** The page where the reader picks a broker and signs in. It works once and only for a few minutes. */
export async function loginPage(keys: Keys, user: ServiceUser, returnTo: string): Promise<string> {
  const { redirectURI } = LoginPage.parse(
    await call(keys, 'POST', '/snapTrade/login', user, {
      connectionType: 'read',
      customRedirect: returnTo,
      immediateRedirect: true,
    })
  );
  const url = new URL(redirectURI);
  if (url.protocol !== 'https:' || !/(^|\.)snaptrade\.com$/.test(url.hostname))
    throw new Error('The broker service sent a page on another site');
  return redirectURI;
}

/** Stops the connection at SnapTrade as well. A reader they no longer know is already gone. */
export async function forgetUser(keys: Keys, userId: string): Promise<void> {
  try {
    await call(keys, 'DELETE', '/snapTrade/deleteUser', { id: userId });
  } catch (err) {
    if (!(err instanceof BrokerError && err.status === 404)) throw err;
  }
}

const SHARES = new Set(['stock', 'adr']);
const positive = (value: string | number | null | undefined) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** US shares the reader owns. Cash, funds, options, shorts and shares listed elsewhere are counted, not kept. */
export function toHoldings(positions: BrokerPosition[]): { holdings: ParsedHolding[]; leftOut: number } {
  const found = new Map<string, ParsedHolding>();
  let leftOut = 0;
  for (const p of positions) {
    if (p.cash_equivalent || p.instrument.kind === 'cash') continue;
    const ticker = (p.instrument.symbol ?? '').toUpperCase();
    const shares = positive(p.units);
    const isUs = (p.instrument.currency ?? 'USD') === 'USD' && /^[A-Z]{1,5}(?:[.-][A-Z])?$/.test(ticker);
    if (!SHARES.has(p.instrument.kind) || !isUs || !shares) leftOut += 1;
    else addHolding(found, { ticker, shares, costBasis: positive(p.cost_basis) });
  }
  return { holdings: [...found.values()].sort((a, b) => a.ticker.localeCompare(b.ticker)), leftOut };
}

export interface BrokerReading {
  /** Zero when the reader closed the page before connecting anything. */
  accounts: number;
  /** The broker has not sent everything yet. */
  waiting: boolean;
  holdings: ParsedHolding[];
  leftOut: number;
  /** Accounts whose holdings the broker does not share. */
  unread: number;
}

export async function readHoldings(keys: Keys, user: ServiceUser): Promise<BrokerReading> {
  const accounts = Accounts.parse(await call(keys, 'GET', '/accounts', user));
  const readable = accounts.filter((a) => !a.sync_status?.holdings?.holdings_unavailable).slice(0, MAX_ACCOUNTS);
  const ready = readable.filter((a) => a.sync_status?.holdings?.initial_sync_completed !== false);
  const lists = await Promise.all(
    ready.map(
      async (a) => Positions.parse(await call(keys, 'GET', `/accounts/${encodeURIComponent(a.id)}/positions/all`, user)).results
    )
  );
  return {
    accounts: accounts.length,
    waiting: ready.length < readable.length,
    ...toHoldings(lists.flat()),
    unread: accounts.length - readable.length,
  };
}

/** Each connection costs money every month, so it ends when Pro does. The reader's list of stocks stays. */
export async function endLapsed(db: AdminDb, keys: Keys, until = Infinity): Promise<number> {
  let ended = 0;
  let after = '00000000-0000-0000-0000-000000000000';
  for (;;) {
    const links = must(
      await db
        .from('broker_links')
        .select('user_id, service_user_id')
        .gt('user_id', after)
        .order('user_id')
        .limit(PAGE)
        .returns<{ user_id: string; service_user_id: string }[]>()
    );
    if (!links.length) return ended;
    after = links[links.length - 1].user_id;
    const readers = await loadReaders(
      db,
      'id',
      links.map((l) => l.user_id)
    );
    const isPro = new Map(readers.map((r) => [r.userId, r.isPro]));
    for (const link of links) {
      if (isPro.get(link.user_id) !== false) continue;
      // The rest is still there tomorrow.
      if (Date.now() > until) return ended;
      try {
        await forgetUser(keys, link.service_user_id);
        const { error } = await db.from('broker_links').delete().eq('user_id', link.user_id);
        if (error) throw new Error(error.message);
        ended += 1;
      } catch (err) {
        console.error('[broker, lapsed]', err instanceof Error ? err.message : err);
      }
    }
  }
}
