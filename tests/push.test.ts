import { describe, expect, it } from 'vitest';
import type { AlertItem } from '@/lib/inbox';
import { isPushService, pushMessage, SubscriptionSchema } from '@/lib/push';

const alert = (over: Partial<AlertItem> = {}): AlertItem => ({
  key: 'k1',
  kind: 'stock',
  type: 'results',
  ticker: 'AMD',
  companySlug: 'amd',
  title: 'AMD reported results',
  detail: 'Revenue grew 20%.',
  date: '2026-12-30',
  tone: 'neutral',
  sourceUrl: null,
  ...over,
});

describe('phone notifications', () => {
  it('posts only to the services browsers use', () => {
    for (const ok of [
      'https://fcm.googleapis.com/fcm/send/abc',
      'https://updates.push.services.mozilla.com/wpush/v2/abc',
      'https://web.push.apple.com/abc',
      'https://wns2-by3p.notify.windows.com/w/?token=abc',
    ])
      expect(isPushService(ok)).toBe(true);
    for (const bad of [
      'http://fcm.googleapis.com/x',
      'https://fcm.googleapis.com:8443/x',
      'https://fcm.googleapis.com@evil.example/x',
      'https://fcm.googleapis.com.evil.example/x',
      'https://evilfcm.googleapis.com/x',
      'https://notify.windows.com.evil.example/x',
      'https://169.254.169.254/latest',
      'not a url',
    ])
      expect(isPushService(bad)).toBe(false);
  });

  it('refuses a subscription without proper keys', () => {
    const endpoint = 'https://fcm.googleapis.com/fcm/send/abc';
    expect(SubscriptionSchema.safeParse({ endpoint, keys: { p256dh: 'BPx_-1', auth: 'a_b' } }).success).toBe(true);
    expect(SubscriptionSchema.safeParse({ endpoint, keys: { p256dh: 'a b', auth: 'x' } }).success).toBe(false);
    expect(SubscriptionSchema.safeParse({ endpoint }).success).toBe(false);
  });

  it('sends one notification however much changed', () => {
    expect(pushMessage([alert()])).toMatchObject({ title: 'AMD reported results', body: 'Revenue grew 20%.', tag: 'k1' });
    const many = pushMessage(['AMD', 'LKQ', 'CDNS', 'TPB', 'AMD'].map((ticker, i) => alert({ ticker, key: `k${i}` })));
    expect(many.title).toBe('5 updates: AMD, LKQ, CDNS and 1 more');
    expect(many.url).toBe('/portfolio/inbox');
    expect(many.body.length).toBeLessThanOrEqual(160);
  });

  it('opens a page on our own site', () => {
    expect(pushMessage([alert()]).url.startsWith('/')).toBe(true);
    expect(pushMessage([alert({ kind: 'note' })]).url).toBe('/portfolio/journal');
  });
});
