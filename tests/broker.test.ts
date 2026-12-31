import { randomBytes } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loginPage, readHoldings, seal, signature, toHoldings, unseal, type BrokerPosition } from '@/lib/broker';

const KEY = 'test key+/=é';
const keys = { clientId: 'CLIENT', consumerKey: KEY, lock: randomBytes(32) };
const position = (
  symbol: string,
  units: string,
  more: Partial<BrokerPosition> & { kind?: string; currency?: string } = {}
): BrokerPosition => {
  const { kind = 'stock', currency = 'USD', ...rest } = more;
  return { instrument: { kind, symbol, currency }, units, cost_basis: null, cash_equivalent: false, ...rest };
};

describe('signing', () => {
  // Recorded from the official library with the same key, time and reader.
  const reader = 'clientId=CLIENT&userId=u-1&userSecret=s%2F%2B%3D1&timestamp=1798739705';
  it.each([
    [
      '/snapTrade/registerUser',
      'clientId=CLIENT&timestamp=1798739705',
      { userId: 'u-1' },
      'TPmIG8rtHGIS/prAY+x6Wv+PX9Zo5KKiKXtES6kKQjI=',
    ],
    [
      '/snapTrade/login',
      reader,
      { connectionType: 'read', customRedirect: 'https://example.com/portfolio?broker=back', immediateRedirect: true },
      'aVbzBVHwpmzXrnX58O1VZoVsiF1Z/AFGnGDoTDf2eHA=',
    ],
    ['/accounts', reader, null, 'WBnMQ9BmbUhr3zE4xwW1ovOyP7qihnuOQKzX74+12EI='],
    ['/accounts/acc-1/positions/all', reader, null, '8s7frzr+1V5NMf8R5jJ9fPbG4xx3IzAFMyqT4/wBwes='],
    [
      '/snapTrade/deleteUser',
      'clientId=CLIENT&userId=u-1&timestamp=1798739705',
      null,
      'd1afMw/jUpn4GXu4dLQNu7H+47v8oupyoetM/CwwGgE=',
    ],
  ])('signs %s the way the service expects', (path, query, content, expected) => {
    expect(signature(path, query, content, KEY)).toBe(expected);
  });
});

describe('what we store about a connection', () => {
  const lock = randomBytes(32);
  it('opens for the same reader and nobody else', () => {
    const sealed = seal('their-secret', 'reader-1', lock);
    expect(sealed).not.toContain('their-secret');
    expect(unseal(sealed, 'reader-1', lock)).toBe('their-secret');
    expect(() => unseal(sealed, 'reader-2', lock)).toThrow();
    expect(() => unseal(sealed, 'reader-1', randomBytes(32))).toThrow();
    expect(() => unseal(sealed.slice(0, -3) + 'AAA', 'reader-1', lock)).toThrow();
  });
});

describe('holdings from a broker', () => {
  it('adds up two accounts and works out the average paid', () => {
    const { holdings } = toHoldings([position('LKQ', '100', { cost_basis: '20' }), position('LKQ', '300', { cost_basis: '40' })]);
    expect(holdings).toEqual([{ ticker: 'LKQ', shares: 400, costBasis: 35 }]);
  });

  it('keeps US shares and counts the rest', () => {
    const { holdings, leftOut } = toHoldings([
      position('MELI', '2'),
      position('BRK.B', '3'),
      position('SHOP.TO', '10', { currency: 'CAD' }),
      position('VOO', '4', { kind: 'etf' }),
      position('RBLX', '-5'),
      position('SPAXX', '900', { kind: 'mutualfund', cash_equivalent: true }),
    ]);
    expect(holdings.map((h) => h.ticker)).toEqual(['BRK.B', 'MELI']);
    expect(leftOut).toBe(3);
  });
});

describe('asking the service', () => {
  afterEach(() => vi.unstubAllGlobals());
  const answers = (table: Record<string, unknown>) => {
    const asked: { url: URL; init: RequestInit }[] = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      const at = new URL(url);
      asked.push({ url: at, init });
      const body = table[at.pathname.replace('/api/v1', '')];
      return new Response(JSON.stringify(body ?? {}), { status: body === undefined ? 500 : 200 });
    });
    return asked;
  };
  const user = { id: 'u', secret: 'hidden' };

  it('only ever asks to read', async () => {
    const asked = answers({ '/snapTrade/login': { redirectURI: 'https://app.snaptrade.com/x' } });
    expect(await loginPage(keys, user, 'https://example.com')).toBe('https://app.snaptrade.com/x');
    expect(JSON.parse(String(asked[0].init.body)).connectionType).toBe('read');
  });

  it('does not send a reader to a page on another site', async () => {
    answers({ '/snapTrade/login': { redirectURI: 'https://snaptrade.com.evil.example/x' } });
    await expect(loginPage(keys, user, 'https://example.com')).rejects.toThrow('another site');
  });

  it('says when a broker is still sending, and skips accounts nobody can read', async () => {
    answers({
      '/accounts': [
        { id: 'a', sync_status: { holdings: { initial_sync_completed: true } } },
        { id: 'b', sync_status: { holdings: { initial_sync_completed: false } } },
        { id: 'c', sync_status: { holdings: { holdings_unavailable: true } } },
      ],
      '/accounts/a/positions/all': { results: [position('LKQ', '5')] },
    });
    expect(await readHoldings(keys, user)).toEqual({
      accounts: 3,
      waiting: true,
      holdings: [{ ticker: 'LKQ', shares: 5, costBasis: null }],
      leftOut: 0,
      unread: 1,
    });
  });

  it('keeps the reader’s secret out of an error', async () => {
    answers({});
    await expect(readHoldings(keys, user)).rejects.toThrow(/^The broker service answered 500$/);
  });
});
