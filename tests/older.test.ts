import { describe, expect, it } from 'vitest';
import { classifyPost } from '@/engine/call-classifier';
import { firstPosts, olderId, withOlder, type OlderCall, type OlderPost } from '@/engine/older';
import { computeTrackRecord } from '@/engine/track-record';
import { getOlder, readOlderPosts } from '@/lib/older';
import type { Call } from '@/lib/types';

const post = (at: string, side: 'long' | 'short' = 'long'): OlderPost => ({
  author: 'some-blog',
  ticker: 'ABC',
  side,
  at,
  title: at,
  url: `https://example.com/${at}`,
  paid: false,
});
const older = (at: string, alphaPct: number | null, side: 'long' | 'short' = 'long'): OlderCall => ({
  ...post(at, side),
  id: olderId(post(at, side)),
  name: 'ABC Inc',
  result:
    alphaPct === null
      ? null
      : {
          entryDate: at,
          lastDate: '2026-12-30',
          sessions: 200,
          returnPct: alphaPct,
          benchmarkPct: 0,
          alphaPct,
          benchmark: 'SPY',
          horizons: {},
        },
});
const recent = (publishedAt: string, alphaPct: number | null) =>
  ({
    id: 'some-blog-abc-long',
    authorId: 'a1',
    ticker: 'ABC',
    companySlug: 'abc',
    publishedAt,
    alphaPct,
    returnPct: alphaPct,
    horizons: {},
    status: alphaPct === null ? 'entry_unverified' : 'scored',
  }) as unknown as Call;
const ids = new Map([['some-blog', 'a1']]);

describe('older calls', () => {
  it('counts a stock and side once, from the first post', () => {
    expect(firstPosts([post('2025-06-01'), post('2024-02-01'), post('2024-05-01', 'short')]).map((p) => p.at)).toEqual([
      '2024-02-01',
      '2024-05-01',
    ]);
  });

  it('measures from the older post even when that is worse for the author', () => {
    const record = computeTrackRecord('a1', withOlder([recent('2026-05-01', 40)], [older('2024-05-01', -30)], ids), []);
    expect(record.scoredCalls).toBe(1);
    expect(record.avgAlphaPct).toBe(-30);
  });

  it('keeps a newer call when the older post has no price', () => {
    const record = computeTrackRecord('a1', withOlder([recent('2026-05-01', 12)], [older('2024-05-01', null)], ids), []);
    expect([record.scoredCalls, record.unscoredCalls, record.avgAlphaPct]).toEqual([1, 0, 12]);
  });

  it('lists a call without a price but does not score it', () => {
    const record = computeTrackRecord('a1', withOlder([], [older('2024-05-01', null)], ids), []);
    expect([record.scoredCalls, record.unscoredCalls]).toEqual([0, 1]);
  });

  it('fills in a call our own prices do not reach', () => {
    const record = computeTrackRecord('a1', withOlder([recent('2024-05-01', null)], [older('2024-05-01', 8)], ids), []);
    expect([record.scoredCalls, record.unscoredCalls, record.avgAlphaPct]).toEqual([1, 0, 8]);
  });
});

describe('the older posts we ship', () => {
  it('has no author, stock and side twice, and a result or an open gap for each', () => {
    const all = getOlder();
    expect(new Set(all.map((o) => o.id)).size).toBe(all.length);
    const shipped = new Set(all.map((o) => o.id));
    expect(readOlderPosts().every((p) => shipped.has(olderId(p)))).toBe(true);
    expect(all.filter((o) => o.result).every((o) => o.result!.entryDate > o.at.slice(0, 10))).toBe(true);
  });

  it('leaves out publications that ask automated readers to stay away', () => {
    expect(readOlderPosts().filter((p) => ['value-punks', 'from-100k-to-1m'].includes(p.author))).toEqual([]);
  });
});

describe('guests', () => {
  const read = (title: string, ticker: string, companyName: string, excerpt = '') =>
    classifyPost({ title, excerpt, ticker, companyName, feedStance: 'long' });

  it('does not credit a host with a guest’s idea', () => {
    for (const [title, ticker, name] of [
      ["Zack Buckley on $PRTH's take private", 'PRTH', 'Priority Technology'],
      ['$TPB: Can Turning Point Brands win? (feat. Saberpoint Capital)', 'TPB', 'Turning Point Brands'],
      ["$TBBB: Tiendas 3B is Mexico's Aldi | Fruit Tree Capital", 'TBBB', 'BBB Foods'],
      ["Podcast: Why Ron Nussbaum sees value in Comcast's (CMCSA) breakup", 'CMCSA', 'Comcast'],
    ])
      expect(read(title, ticker, name).reason).toBe('guest');
  });

  it('still counts an author’s own write-up', () => {
    expect(read('Quick Value #343 - LKQ', 'LKQ', 'LKQ Corp').kind).toBe('call');
    expect(read('Doubling Down on $MELI', 'MELI', 'MercadoLibre').reason).not.toBe('guest');
    expect(read('Going Long on $ACI', 'ACI', 'Albertsons').reason).not.toBe('guest');
    expect(read('Trade idea | Main Street Capital', 'MAIN', 'Main Street Capital Corp').kind).toBe('call');
    expect(read('Abacus Global Management is cheap $ABX', 'ABX', 'Abacus Global Management').kind).toBe('call');
  });
});
