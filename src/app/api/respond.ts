import { NextResponse } from 'next/server';

const PRIVATE = { 'Cache-Control': 'private, no-store' };

export const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: PRIVATE });

export const fail = (status: number, error: string, extra: Record<string, unknown> = {}) =>
  json({ error, ...extra }, status);

/** What a visitor reads on a deployment without a database. */
export const accountsOffline = () => fail(503, 'Accounts are not connected on this site yet. Please try again later.');

export const signInFirst = () => fail(401, 'Please sign in first.', { requiresAuth: true });

/** Details go to the server log. The visitor gets one plain sentence. */
export function unexpected(where: string, err: unknown) {
  console.error(`[${where}]`, err instanceof Error ? err.message : err);
  return fail(500, 'Something went wrong on our side. Please try again in a minute.');
}
