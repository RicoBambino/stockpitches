import { NextResponse } from 'next/server';
import { getServerEntitlement } from '@/lib/auth';

export async function GET() {
  const entitlement = await getServerEntitlement();
  return NextResponse.json(entitlement, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
