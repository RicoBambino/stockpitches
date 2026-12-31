const WAIT_MS = 12_000;
const MAX_BYTES = 8_000_000;

/**
 * Looks for a code in a publication's own feed. The address is the one we already follow and never comes
 * from the visitor. A feed carries the author's posts and description but no readers' comments, so finding
 * the code there means someone who runs the publication put it there.
 */
export async function feedHasCode(
  feedUrl: string,
  code: string,
  get: typeof fetch = fetch
): Promise<'found' | 'missing' | 'no_answer'> {
  try {
    const res = await get(feedUrl, {
      signal: AbortSignal.timeout(WAIT_MS),
      cache: 'no-store',
      headers: {
        'User-Agent': 'StockPitches.com author check (+https://stockpitches.com)',
        Accept: 'application/rss+xml, application/atom+xml, text/xml',
      },
    });
    if (!res.ok || !res.body) return 'no_answer';
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let tail = '';
    for (let read = 0; read < MAX_BYTES;) {
      const { done, value } = await reader.read();
      if (done) return 'missing';
      read += value.byteLength;
      tail += decoder.decode(value, { stream: true });
      if (tail.includes(code)) {
        await reader.cancel();
        return 'found';
      }
      // The code can be split over two pieces, so the end of each piece is kept.
      tail = tail.slice(-code.length);
    }
    await reader.cancel();
    return 'missing';
  } catch {
    return 'no_answer';
  }
}
