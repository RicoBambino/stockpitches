import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { isSupabaseConfigured } from '@/lib/supabase/server';

/**
 * Renews a sign-in that has run out before the page is built. Pages cannot save cookies themselves,
 * so without this a reader who comes back after an hour would lose the renewed session.
 */
export async function proxy(request: NextRequest) {
  const mayBeSignedIn = request.cookies.getAll().some((c) => c.name.startsWith('sb-'));
  if (!mayBeSignedIn || !isSupabaseConfigured()) return NextResponse.next();

  let response = NextResponse.next({ request });
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(renewed) {
        for (const { name, value } of renewed) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of renewed) response.cookies.set(name, value, options);
      },
    },
  });
  // Only renews. Every page and route still checks the session with the auth server itself.
  await supabase.auth.getSession();
  return response;
}

export const config = {
  matcher: ['/((?!_next/|auth/|.*\\.(?:svg|png|ico|txt|xml)$).*)'],
};
