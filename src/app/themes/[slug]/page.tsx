import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getAllCompanies } from '@/lib/repository';
import { getIdeaRows } from '@/lib/ideas';
import { SITE_URL, THEME_DESCRIPTIONS } from '@/lib/format';
import { CompanyCollection } from '@/components/CompanyCollection';

type Props = { params: Promise<{ slug: string }> };

// Every known page is built ahead of time, so there is no loading state to stream.
export const instant = false;

export function generateStaticParams() {
  return Object.keys(THEME_DESCRIPTIONS).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const info = THEME_DESCRIPTIONS[slug];
  if (!info) return { title: 'Theme not found' };
  return {
    title: `${info.label} stock pitches`,
    description: `${info.description} Each pitch is measured against the index.`,
    alternates: { canonical: `${SITE_URL}/themes/${slug}` },
  };
}

export default async function ThemePage({ params }: Props) {
  const { slug } = await params;
  const info = THEME_DESCRIPTIONS[slug];
  if (!info) notFound();
  const tickers = new Set(getAllCompanies({ theme: slug }).map((c) => c.ticker));
  return <CompanyCollection title={info.label} intro={info.description} rows={getIdeaRows().filter((r) => tickers.has(r.ticker))} />;
}
