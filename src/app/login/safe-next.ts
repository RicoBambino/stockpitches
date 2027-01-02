const HERE = 'https://here.invalid';

/** Where to go after signing in. Anything but a page of this site falls back to the portfolio. */
export function safeNext(value: string | null | undefined, fallback = '/portfolio'): string {
  if (!value?.startsWith('/')) return fallback;
  try {
    const url = new URL(value, HERE);
    // Browsers read "//", "/\" and "/.//" as the start of another address.
    if (url.origin !== HERE || url.pathname.startsWith('//')) return fallback;
    if (/^\/(login|auth|api)(\/|$)/.test(url.pathname)) return fallback;
    return url.pathname + url.search + url.hash;
  } catch {
    return fallback;
  }
}
