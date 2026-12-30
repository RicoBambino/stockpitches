import { API_DAILY_LIMIT, hashApiKey, readBearerKey, toCsv } from '@/lib/api-keys';
import { getServerEntitlement } from '@/lib/auth';
import { SITE_URL } from '@/lib/format';
import { isPaidStatus } from '@/lib/plans';
import { getLiveStore } from '@/lib/repository';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { fail, unexpected } from '../respond';

type Access = { ok: true; headers: Record<string, string> } | { ok: false; response: Response };

const denied = (status: number, error: string, extra: Record<string, unknown> = {}): Access => ({
  ok: false,
  response: fail(status, error, extra),
});

/** Accepts an API key, or the browser session of a signed-in Pro reader. */
export async function authorizeApi(req: Request): Promise<Access> {
  const header = req.headers.get('authorization');
  if (!header) {
    const reader = await getServerEntitlement();
    if (reader.isPro) return { ok: true, headers: {} };
    if (reader.authenticated) {
      return denied(402, 'Downloads and the API come with Pro.', { upgradeUrl: `${SITE_URL}/pricing` });
    }
    return denied(401, 'This needs a Pro API key. Send it as "Authorization: Bearer sp_live_...".', {
      upgradeUrl: `${SITE_URL}/pricing`,
    });
  }

  const key = readBearerKey(header);
  if (!key) return denied(401, 'That does not look like a StockPitches API key.');
  const db = createSupabaseAdminClient();
  if (!db) return denied(503, 'API keys are not connected on this site yet.');

  const { data: row, error } = await db
    .from('api_keys')
    .select('id, user_id')
    .eq('key_hash', hashApiKey(key))
    .is('revoked_at', null)
    .maybeSingle<{ id: string; user_id: string }>();
  if (error) return { ok: false, response: unexpected('api access', new Error(error.message)) };
  if (!row) return denied(401, 'This API key does not exist or was revoked.');

  const { data: owner, error: ownerError } = await db
    .from('profiles')
    .select('subscription_tier, subscription_status, role')
    .eq('id', row.user_id)
    .maybeSingle<{ subscription_tier: string; subscription_status: string; role: string }>();
  if (ownerError) return { ok: false, response: unexpected('api access', new Error(ownerError.message)) };
  const isPro =
    owner?.role === 'admin' || (owner?.subscription_tier === 'pro' && isPaidStatus(owner.subscription_status));
  if (!isPro) {
    return denied(402, 'This key belongs to an account without Pro. It works again as soon as Pro is back.', {
      upgradeUrl: `${SITE_URL}/pricing`,
    });
  }

  const { data: used, error: countError } = await db.rpc('count_api_request', { p_key_id: row.id });
  if (countError) return { ok: false, response: unexpected('api access', new Error(countError.message)) };
  const midnight = new Date();
  midnight.setUTCHours(24, 0, 0, 0);
  const headers = {
    'X-RateLimit-Limit': String(API_DAILY_LIMIT),
    'X-RateLimit-Remaining': String(Math.max(0, API_DAILY_LIMIT - used)),
    'X-RateLimit-Reset': String(Math.floor(midnight.getTime() / 1000)),
  };
  if (used > API_DAILY_LIMIT) {
    const response = fail(429, `This key has made ${API_DAILY_LIMIT} requests today. It starts again at midnight UTC.`);
    for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
    response.headers.set('Retry-After', String(Math.ceil((midnight.getTime() - Date.now()) / 1000)));
    return { ok: false, response };
  }
  return { ok: true, headers };
}

const MAX_LIMIT = 1000;

function readCount(params: URLSearchParams, name: string, fallback: number): number {
  const n = Number(params.get(name) ?? fallback);
  return Number.isInteger(n) && n >= 0 ? n : fallback;
}

/**
 * One list endpoint: checks access, pages the rows and answers as JSON or CSV.
 * `name` is both the JSON field and the file name.
 */
export async function listResponse<T extends object>(
  req: Request,
  name: string,
  load: (params: URLSearchParams) => T[],
  options: { csvRows?: (rows: T[]) => object[]; totalAs?: string } = {}
): Promise<Response> {
  const access = await authorizeApi(req);
  if (!access.ok) return access.response;

  const params = new URL(req.url).searchParams;
  const all = load(params);
  const offset = readCount(params, 'offset', 0);
  const limit = Math.min(readCount(params, 'limit', MAX_LIMIT), MAX_LIMIT);
  const page = all.slice(offset, offset + limit);
  const asOf = getLiveStore().lastUpdatedAt;
  const headers = { 'Cache-Control': 'private, no-store', ...access.headers };

  if (params.get('format') === 'csv') {
    // The mark at the start makes Excel read accents and quotes correctly.
    return new Response(`\uFEFF${toCsv(options.csvRows?.(page) ?? page)}`, {
      headers: {
        ...headers,
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="stockpitches-${name}-${asOf.slice(0, 10)}.csv"`,
      },
    });
  }
  return Response.json(
    {
      meta: {
        source: 'StockPitches API v1',
        lastUpdatedAt: asOf,
        [options.totalAs ?? 'total']: all.length,
        count: page.length,
        offset,
        note: 'Returns and percentages only. Prices are not included. Information, not investment advice.',
      },
      [name]: page,
    },
    { headers }
  );
}
