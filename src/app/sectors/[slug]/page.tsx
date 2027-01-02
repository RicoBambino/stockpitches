import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTaxonomyFacets } from '@/lib/repository';
import { getIdeaRows } from '@/lib/ideas';
import { SITE_URL } from '@/lib/format';
import { CompanyCollection } from '@/components/CompanyCollection';

type Props = { params: Promise<{ slug: string }> };

const find = (slug: string) => getTaxonomyFacets().sectors.find((s) => s.slug === slug);

// Every known page is built ahead of time, so there is no loading state to stream.
export const instant = false;

export function generateStaticParams() {
  return getTaxonomyFacets().sectors.map((s) => ({ slug: s.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const sector = find((await params).slug);
  if (!sector) return { title: 'Sector not found' };
  return {
    title: `${sector.name} stock pitches`,
    description: `Public pitches on ${sector.count} ${sector.name.toLowerCase()} stocks, each measured against the index and checked against SEC filings.`,
    alternates: { canonical: `${SITE_URL}/sectors/${sector.slug}` },
  };
}

export default async function SectorPage({ params }: Props) {
  const { slug } = await params;
  const sector = find(slug);
  if (!sector) notFound();
  return (
    <CompanyCollection
      title={sector.name}
      intro={`Independent authors have written about ${sector.count} ${sector.count === 1 ? 'company' : 'companies'} in this sector.`}
      rows={getIdeaRows().filter((r) => r.sectorSlug === slug)}
    />
  );
}
