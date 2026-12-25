import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { z } from 'zod';
import { getCompanyBySlugOrTicker } from '@/lib/repository';
import {
  FEATURED_SHOWCASE_SLUGS,
  FREE_METER_LIMIT,
  METER_COOKIE_NAME,
  signMeterSlugs,
  verifyMeterCookie,
} from '@/lib/meter';

const unlockSchema = z.object({
  slug: z.string().min(1).max(20),
});

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const parsed = unlockSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid ticker slug.' }, { status: 400 });
    }

    const company = getCompanyBySlugOrTicker(parsed.data.slug);
    if (!company) {
      return NextResponse.json({ error: 'Company not found.' }, { status: 404 });
    }

    const slug = company.slug.toLowerCase();
    const cookieStore = await cookies();
    const currentSlugs = verifyMeterCookie(cookieStore.get(METER_COOKIE_NAME)?.value);

    if (FEATURED_SHOWCASE_SLUGS.has(slug) || currentSlugs.includes(slug)) {
      return NextResponse.json({
        unlocked: true,
        usedFreeReads: currentSlugs.length,
        remainingFreeReads: Math.max(0, FREE_METER_LIMIT - currentSlugs.length),
      });
    }

    if (currentSlugs.length >= FREE_METER_LIMIT) {
      return NextResponse.json(
        {
          error: 'All 2 free dossier reads used this month. Upgrade to Reader Pass ($7/mo) for unlimited access.',
          upgradeUrl: '/pricing',
          usedFreeReads: currentSlugs.length,
          remainingFreeReads: 0,
        },
        { status: 402 }
      );
    }

    const nextSlugs = [...currentSlugs, slug];
    const signedValue = signMeterSlugs(nextSlugs);

    const response = NextResponse.json({
      unlocked: true,
      usedFreeReads: nextSlugs.length,
      remainingFreeReads: Math.max(0, FREE_METER_LIMIT - nextSlugs.length),
    });

    response.cookies.set(METER_COOKIE_NAME, signedValue, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 24 * 30, // 30-day rolling allowance
    });

    return response;
  } catch {
    return NextResponse.json({ error: 'Could not unlock dossier right now.' }, { status: 500 });
  }
}
