import { publicFeed } from '@/lib/public-feeds';
import { getAllCompanies, getCompanyBySlugOrTicker } from '@/lib/repository';

export function generateStaticParams() {
  return getAllCompanies().map((c) => ({ ticker: c.slug }));
}

export async function GET(_req: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const company = getCompanyBySlugOrTicker((await params).ticker);
  if (!company) return new Response('Not found', { status: 404 });
  return publicFeed({
    title: `${company.name} (${company.ticker}) on StockPitches`,
    description: `Pitches, short reports, failing checks and insider buying at ${company.name}.`,
    path: `/stocks/${company.slug}`,
    self: `/stocks/${company.slug}/feed.xml`,
    keep: (e) => e.companySlug === company.slug,
  });
}
