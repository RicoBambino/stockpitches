import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function POST() {
  const supabase = await createSupabaseServerClient();
  if (supabase) {
    // The default would end every session of this account, including those in other apps that share the project.
    await supabase.auth.signOut({ scope: 'local' });
  }
  return NextResponse.json({ ok: true });
}
