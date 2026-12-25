import { NextResponse } from 'next/server';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { SITE_URL } from '@/lib/format';

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const token = searchParams.get('token');
  if (!token || token.length < 16) {
    return NextResponse.redirect(`${SITE_URL}/?newsletter=invalid`);
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return NextResponse.redirect(`${SITE_URL}/?newsletter=unavailable`);
  }

  const { data } = await admin
    .from('newsletter_subscribers')
    .update({ confirmed: true, confirmed_at: new Date().toISOString() })
    .eq('verification_token', token)
    .select('id')
    .maybeSingle();

  return NextResponse.redirect(
    `${SITE_URL}/?newsletter=${data ? 'confirmed' : 'invalid'}`
  );
}
