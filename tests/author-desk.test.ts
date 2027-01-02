import { describe, expect, it } from 'vitest';
import { newProofCode, notesFor, NoteSchema, possibleExit, SILENT } from '@/lib/author-desk';
import { feedHasCode } from '@/lib/feed-proof';

const feed = (parts: string[], status = 200): typeof fetch =>
  (async () =>
    new Response(
      new ReadableStream({
        start(c) {
          for (const p of parts) c.enqueue(new TextEncoder().encode(p));
          c.close();
        },
      }),
      { status }
    )) as typeof fetch;

describe('proof that a publication is yours', () => {
  const code = newProofCode();

  it('gives everyone a different code that cannot be guessed', () => {
    expect(code).toMatch(/^stockpitches-verify-[0-9a-f]{24}$/);
    expect(newProofCode()).not.toBe(code);
  });

  it('finds the code, even when it arrives in two pieces', async () => {
    expect(await feedHasCode('https://example.com/feed', code, feed([`<description>${code}</description>`]))).toBe('found');
    expect(
      await feedHasCode('https://example.com/feed', code, feed(['<rss>' + code.slice(0, 25), code.slice(25) + '</rss>']))
    ).toBe('found');
  });

  it('says no when it is somebody else’s code, and does not mistake silence for a no', async () => {
    expect(await feedHasCode('https://example.com/feed', code, feed([newProofCode()]))).toBe('missing');
    expect(await feedHasCode('https://example.com/feed', code, feed([code], 403))).toBe('no_answer');
    const down = (async () => {
      throw new Error('down');
    }) as unknown as typeof fetch;
    expect(await feedHasCode('https://example.com/feed', code, down)).toBe('no_answer');
  });
});

describe('what an author can add', () => {
  it('needs words for a reply and tidies the spacing', () => {
    expect(NoteSchema.safeParse({ kind: 'reply', callId: 'a', body: '   ' }).success).toBe(false);
    expect(NoteSchema.parse({ kind: 'reply', callId: 'a', body: ' one\r\n\n\n\ntwo ' }).body).toBe('one\n\ntwo');
    expect(NoteSchema.safeParse({ kind: 'reply', callId: 'a', body: 'x'.repeat(601) }).success).toBe(false);
  });

  it('takes a day for a sale and one of two verdicts for a claim', () => {
    expect(NoteSchema.parse({ kind: 'exit', callId: 'a', soldOn: '2026-11-03' }).body).toBe('');
    expect(NoteSchema.safeParse({ kind: 'exit', callId: 'a', soldOn: '2026-02-31' }).success).toBe(false);
    expect(NoteSchema.safeParse({ kind: 'claim', callId: 'a', claimId: 'c', verdict: 'maybe' }).success).toBe(false);
  });

  it('refuses a sale before the post or after today', () => {
    expect(possibleExit('2026-10-31', '2026-11-01T09:00:00Z', '2026-12-31')).toBe(false);
    expect(possibleExit('2026-11-01', '2026-11-01T09:00:00Z', '2026-12-31')).toBe(true);
    expect(possibleExit('2027-01-01', '2026-11-01T09:00:00Z', '2026-12-31')).toBe(false);
  });

  it('shows nothing for a call nobody wrote about', () => {
    expect(notesFor(SILENT, 'a')).toEqual([]);
  });
});
