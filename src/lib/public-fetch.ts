import dns from 'node:dns';
import https from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import zlib from 'node:zlib';

/**
 * Opens an address that a visitor typed in. It may only ever reach the public web: the check sits where the
 * connection is made, so neither a redirect nor a name that points inward can get around it.
 */
const INWARD = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24],
  ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24],
  ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) INWARD.addSubnet(net, bits, 'ipv4');

/** Only 2000::/3 is public, less the ranges in it that wrap an older address or are kept for examples. */
const PUBLIC_V6 = new BlockList();
PUBLIC_V6.addSubnet('2000::', 3, 'ipv6');
for (const [net, bits] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]] as const) INWARD.addSubnet(net, bits, 'ipv6');

export const isPublicAddress = (address: string): boolean => {
  const family = isIP(address);
  if (family === 4) return !INWARD.check(address, 'ipv4');
  return family === 6 && PUBLIC_V6.check(address, 'ipv6') && !INWARD.check(address, 'ipv6');
};

/** A name on the public web: no address, port, sign-in or single word. */
export function isPublicHost(host: string): boolean {
  return host.length <= 253 && !isIP(host) && /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/.test(host) && !/\.(?:local|localhost|internal|lan|home|arpa|test|invalid|example|onion)$/.test(host);
}

const isAllowed = (url: URL) => url.protocol === 'https:' && !url.port && !url.username && !url.password && isPublicHost(url.hostname);

const guardedLookup: LookupFunction = (host, options, done) => {
  dns.lookup(host, { ...options, all: true }, (err, found) => {
    if (err) return done(err, '', 4);
    if (!found.length || !found.every((a) => isPublicAddress(a.address))) return done(new Error('Not a public address'), '', 4);
    if (options.all) return done(null, found);
    done(null, found[0].address, found[0].family);
  });
};

export interface PublicAnswer {
  status: number;
  url: string;
  text: string;
}

const AGENT = process.env.READER_USER_AGENT?.trim() || 'StockPitches.com Reader/1.0 (+https://stockpitches.com)';
const MOST_REDIRECTS = 4;
const MOST_BYTES = 6_000_000;

function open(url: URL, signal: AbortSignal): Promise<{ status: number; location: string | null; text: string }> {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { lookup: guardedLookup, signal, headers: { 'User-Agent': AGENT, Accept: '*/*', 'Accept-Encoding': 'gzip' } }, (res) => {
      const status = res.statusCode ?? 0;
      const location = status >= 300 && status < 400 ? (res.headers.location ?? null) : null;
      if (location) {
        res.destroy();
        return resolve({ status, location, text: '' });
      }
      const body = res.headers['content-encoding'] === 'gzip' ? res.pipe(zlib.createGunzip()) : res;
      const parts: Buffer[] = [];
      let size = 0;
      body.on('data', (part: Buffer) => {
        size += part.length;
        // Counted after unpacking, so a small file that unpacks to a huge one stops here as well.
        if (size > MOST_BYTES) return req.destroy(new Error('Too large'));
        parts.push(part);
      });
      body.on('end', () => resolve({ status, location: null, text: Buffer.concat(parts).toString('utf-8') }));
      body.on('error', reject);
      res.on('error', reject);
    });
    req.on('error', reject);
    // A server can answer a plain question with "let us speak something else". Node then ends the request without a word.
    req.on('upgrade', (_, socket) => {
      socket.destroy();
      reject(new Error('Not a page'));
    });
    signal.addEventListener('abort', () => reject(new Error('No answer in time')), { once: true });
  });
}

/** Throws when the address is not on the public web, or does not answer in time. */
export async function publicFetch(address: string, timeoutMs = 8_000): Promise<PublicAnswer> {
  const signal = AbortSignal.timeout(timeoutMs);
  let url = new URL(address);
  for (let i = 0; i <= MOST_REDIRECTS; i++) {
    if (!isAllowed(url)) throw new Error('Not a public address');
    const { status, location, text } = await open(url, signal);
    if (!location) return { status, url: url.href, text };
    url = new URL(location, url);
  }
  throw new Error('Too many redirects');
}
