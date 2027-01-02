import dns from 'node:dns';
import { EventEmitter } from 'node:events';
import https from 'node:https';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { extractLink, extractTag, feedItems } from '@/engine/feed-xml';
import { feedLinkIn, findCalls, readArchive, readFeed, recordOf, scoreCalls, type NewsletterPost } from '@/engine/newsletter';
import { mayOpen } from '@/engine/robots-txt';
import type { SecIssuer } from '@/engine/sec-universe';
import { checksAreOpen, hostOf } from '@/lib/check-newsletter';
import { stripHtml } from '@/lib/html';
import { isPublicAddress, isPublicHost, publicFetch } from '@/lib/public-fetch';

const NOW = '2026-12-31T12:00:00.000Z';
const issuer = (ticker: string, name: string, cik = ticker): [string, SecIssuer] => [ticker, { ticker, name, cik }];
const universe = new Map([issuer('LKQ', 'LKQ Corp'), issuer('GDOT', 'Green Dot Corp'), issuer('WEN', "Wendy's Co"), issuer('AAPL', 'Apple Inc.')]);
const post = (title: string, over: Partial<NewsletterPost> = {}): NewsletterPost => ({ title, summary: '', url: 'https://letter.test/p', at: '2026-03-02T14:00:00.000Z', paid: false, ...over });

describe('the address a visitor types', () => {
  it.each([
    ['https://www.valueletter.com/p/some-post?x=1', 'www.valueletter.com'],
    ['valueletter.substack.com', 'valueletter.substack.com'],
    ['  HTTP://ValueLetter.com. ', 'valueletter.com'],
    ['https://substack.com/@valueletter', 'valueletter.substack.com'],
    ['open.substack.com/pub/valueletter/p/x', 'valueletter.substack.com'],
  ])('%s', (typed, host) => expect(hostOf(typed)).toBe(host));

  it.each(['', 'letter', 'localhost', '127.0.0.1', 'http://169.254.169.254/latest', '[::1]', 'https://a.com:8080', 'https://me:pw@a.com', 'ftp://a.com', 'printer.local', 'db.internal', 'substack.com', 'javascript:alert(1)'])(
    'refuses %j',
    (typed) => expect(hostOf(typed)).toBeNull()
  );
});

describe('the live site', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('looks up prices for visitors only from a licensed source', () => {
    vi.stubEnv('TIINGO_API_KEY', '');
    vi.stubEnv('EODHD_API_KEY', '');
    vi.stubEnv('VERCEL_ENV', 'preview');
    expect(checksAreOpen()).toBe(true);
    vi.stubEnv('VERCEL_ENV', 'production');
    expect(checksAreOpen()).toBe(false);
    vi.stubEnv('TIINGO_API_KEY', 'a-long-enough-key');
    expect(checksAreOpen()).toBe(true);
  });
});

describe('reaching only the public web', () => {
  afterEach(() => vi.restoreAllMocks());

  it('knows which addresses point inward', () => {
    for (const a of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:10.0.0.1', '64:ff9b::a00:1', '2002:a00:1::', 'nonsense'])
      expect([a, isPublicAddress(a)]).toEqual([a, false]);
    for (const a of ['8.8.8.8', '172.32.0.1', '2606:4700::1111']) expect([a, isPublicAddress(a)]).toEqual([a, true]);
    expect(isPublicHost('letter.example')).toBe(false);
    expect(isPublicHost('letter.com')).toBe(true);
  });

  it('refuses a public name that leads to a private machine', async () => {
    const lookup = vi.spyOn(dns, 'lookup').mockImplementation(((_host: string, _options: unknown, done: (e: null, a: unknown) => void) => done(null, [{ address: '10.0.0.5', family: 4 }])) as never);
    await expect(publicFetch('https://letter.com/feed')).rejects.toThrow('Not a public address');
    expect(lookup).toHaveBeenCalled();
  });

  it('refuses one of two addresses being private, and anything but https', async () => {
    vi.spyOn(dns, 'lookup').mockImplementation(((_h: string, _o: unknown, done: (e: null, a: unknown) => void) => done(null, [{ address: '8.8.8.8', family: 4 }, { address: '127.0.0.1', family: 4 }])) as never);
    await expect(publicFetch('https://letter.com/')).rejects.toThrow('Not a public address');
    await expect(publicFetch('http://letter.com/')).rejects.toThrow('Not a public address');
    await expect(publicFetch('https://127.0.0.1/')).rejects.toThrow('Not a public address');
  });

  it('gives up on a server that wants to speak something else, or says nothing', async () => {
    const answer = (then: (req: EventEmitter) => void) =>
      vi.spyOn(https, 'get').mockImplementationOnce((() => {
        const req = new EventEmitter();
        setImmediate(() => then(req));
        return req;
      }) as never);
    const destroy = vi.fn();
    answer((req) => req.emit('upgrade', {}, { destroy }));
    await expect(publicFetch('https://letter.com/feed')).rejects.toThrow('Not a page');
    expect(destroy).toHaveBeenCalled();
    answer(() => {});
    await expect(publicFetch('https://letter.com/feed', 30)).rejects.toThrow('No answer in time');
  });
});

describe('the rules a site sets for readers', () => {
  const robots = 'User-agent: *\nDisallow: /private\nAllow: /private/open\nDisallow: /*.pdf$\nDisallow: /search*q=\n\nUser-agent: BadBot\nDisallow: /';

  it.each([
    ['/', true],
    ['/private', false],
    ['/private/open/x', true],
    ['/a/b.pdf', false],
    ['/a/b.pdf?x', true],
    ['/search?page=2&q=x', false],
    ['/search', true],
  ])('%s', (path, allowed) => expect(mayOpen(robots, path, 'our reader')).toBe(allowed));

  it('a group with our name comes before the one for everybody', () => {
    expect(mayOpen(robots, '/', 'badbot')).toBe(false);
    expect(mayOpen('User-agent: a\nUser-agent: our reader\nDisallow: /x\n\nUser-agent: *\nDisallow: /', '/y', 'our reader')).toBe(true);
    expect(mayOpen('', '/x', 'our reader')).toBe(true);
    expect(mayOpen('User-agent: *\nDisallow:', '/x', 'our reader')).toBe(true);
  });
});

describe('reading the posts', () => {
  it('from the open list of a Substack site', () => {
    const page = readArchive(
      JSON.stringify({
        posts: [
          { title: 'LKQ: a cheap distributor', subtitle: 'Long $LKQ', canonical_url: 'https://letter.test/p/lkq', post_date: '2026-03-02T14:00:00Z', audience: 'only_paid', publication_id: 7, publishedBylines: [{ publicationUsers: [{ publication: { id: 7, name: 'Value Letter' } }] }] },
          { title: 'From the future', canonical_url: 'https://letter.test/p/2', post_date: '2027-03-02T14:00:00Z' },
          { title: 'Bad link', canonical_url: 'javascript:alert(1)', post_date: '2026-03-02T14:00:00Z' },
          null,
        ],
        nextCursor: 'abc',
      }),
      NOW
    )!;
    expect(page).toMatchObject({ next: 'abc', name: 'Value Letter', posts: [{ title: 'LKQ: a cheap distributor', paid: true }] });
    expect(page.posts).toHaveLength(1);
    expect(readArchive('<html>', NOW)).toBeNull();
    expect(readArchive('{"error":"no"}', NOW)).toBeNull();
  });

  it('from RSS and from Atom', () => {
    const rss = readFeed(
      `<?xml version="1.0"?><rss><channel><title>Value &amp; Co</title><item><title><![CDATA[Long LKQ]]></title><link>https://letter.test/1</link><pubDate>Mon, 02 Mar 2026 14:00:00 GMT</pubDate><description>&lt;p&gt;Cheap&lt;/p&gt;</description></item></channel></rss>`,
      NOW
    )!;
    expect(rss).toEqual({ name: 'Value & Co', posts: [{ title: 'Long LKQ', summary: 'Cheap', url: 'https://letter.test/1', at: '2026-03-02T14:00:00.000Z', paid: false }] });
    const atom = readFeed(`<feed><title>A</title><entry><title>T</title><link rel="alternate" href="https://letter.test/2"/><published>2026-03-02T14:00:00Z</published></entry></feed>`, NOW)!;
    expect(atom.posts[0].url).toBe('https://letter.test/2');
    expect(readFeed('<html><body>Hi</body></html>', NOW)).toBeNull();
  });

  it('finds the feed a home page points to', () => {
    const link = (href: string, title = '') => `<link rel="alternate" type="application/rss+xml" title="${title}" href="${href}">`;
    expect(feedLinkIn(`<head>${link('/comments/feed', 'Comments')}${link('/feed?a=1&amp;b=2')}</head>`, 'https://letter.test/')).toBe('https://letter.test/feed?a=1&b=2');
    expect(feedLinkIn(link('https://['), 'https://letter.test/')).toBeNull();
    expect(feedLinkIn('<head></head>', 'https://letter.test/')).toBeNull();
  });

  it('keeps the parts of a feed apart', () => {
    expect(feedItems('<item>a</item><ITEM x="1">b</ITEM><item>never closed')).toEqual(['<item>a</item>', '<ITEM x="1">b</ITEM>']);
    expect(extractTag('<title>a<b>c</b></title>', 'title')).toBe('a c');
    expect(extractTag('<title>open', 'title')).toBe('');
    expect(extractLink('<link rel="x"><link href="https://a.com/b">')).toBe('https://a.com/b');
  });

  it('is done quickly with a page made to keep it busy', () => {
    const start = performance.now();
    for (const piece of ['<item>', '<a ', '<item><title', '<![CDATA[', '<link href=', '&lt;a ', '<item></item>']) {
      const page = `<rss>${piece.repeat(100_000)}`;
      readFeed(page, NOW);
      feedLinkIn(page, 'https://letter.test/');
      stripHtml(page);
    }
    mayOpen(`User-agent: *\n${`Disallow: /${'*a'.repeat(200)}*b$\n`.repeat(900)}`, `/${'a'.repeat(300)}`, 'x');
    // Seconds, not the hours that starting over at every opening tag would take.
    expect(performance.now() - start).toBeLessThan(4000);
  });
});

describe('what counts as a call', () => {
  const found = (...posts: NewsletterPost[]) => findCalls(posts, universe);

  it('one stock and a side', () => {
    const { calls } = found(post('Long $LKQ: a cheap distributor'), post('Short GDOT', { summary: 'We are short $GDOT because deposits are leaving.', url: 'https://letter.test/2' }));
    expect(calls.map((c) => [c.ticker, c.side]).sort()).toEqual([['GDOT', 'short'], ['LKQ', 'long']]);
  });

  it('a company named in full at the start of the headline', () => {
    expect(found(post('Green Dot: Creating a standalone bank')).calls.map((c) => c.ticker)).toEqual(['GDOT']);
    expect(found(post('Quick Value #343 - LKQ')).calls.map((c) => c.ticker)).toEqual(['LKQ']);
    // A word in a sentence is not the subject of the post.
    expect(found(post('An apple a day keeps the doctor away')).calls).toEqual([]);
  });

  it('counts the first post on a stock, and says what it left out', () => {
    const { calls, skipped } = found(post('Long $LKQ again', { at: '2026-05-01T00:00:00.000Z' }), post('Long $LKQ: first time'), post('Weekly links and a recipe'));
    expect(calls).toHaveLength(1);
    expect(calls[0].at).toBe('2026-03-02T14:00:00.000Z');
    expect(skipped).toMatchObject({ repeat: 1, no_stock: 1 });
  });

  it('scores from the next open against the index, and leaves out what is too young', () => {
    const bars = (from: number, step: number) =>
      Array.from({ length: 30 }, (_, i) => {
        const price = from + i * step;
        return { date: new Date(Date.parse('2026-03-02') + i * 86_400_000).toISOString().slice(0, 10), open: price, high: price, low: price, close: price, adjClose: price, volume: 1 };
      });
    const { calls } = found(post('Long $LKQ: a cheap distributor'), post('Long $GDOT', { url: 'https://letter.test/2', at: '2026-03-30T14:00:00.000Z' }));
    const scored = scoreCalls(calls, { LKQ: bars(100, 1), GDOT: bars(50, 1), SPY: bars(500, 1) } as never, () => 'SPY');
    const lkq = scored.find((c) => c.ticker === 'LKQ')!;
    expect(lkq.result).toMatchObject({ entryDate: '2026-03-03', benchmark: 'SPY' });
    expect(lkq.result!.alphaPct).toBeGreaterThan(20);
    expect(scored.find((c) => c.ticker === 'GDOT')!.result).toBeNull();
    expect(recordOf(scored)).toMatchObject({ scored: 1, ahead: 1 });
    expect(recordOf([])).toEqual({ scored: 0, ahead: 0, medianPct: null });
  });
});
