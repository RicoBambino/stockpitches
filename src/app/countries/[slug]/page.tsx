import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getAllCompanies, getTaxonomyFacets } from '@/lib/repository';
import { getIdeaRows } from '@/lib/ideas';
import { SITE_URL } from '@/lib/format';
import { CompanyCollection } from '@/components/CompanyCollection';

type Props = { params: Promise<{ slug: string }> };

const find = (slug: string) => getTaxonomyFacets().countries.find((c) => c.slug === slug);

// Every known page is built ahead of time, so there is no loading state to stream.
export const instant = false;

export function generateStaticParams() {
  return getTaxonomyFacets().countries.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const country = find((await params).slug);
  if (!country) return { title: 'Country not found' };
  return {
    title: `${country.name} stock pitches`,
    description: `Public pitches on ${country.count} companies based in ${country.name}, each measured against the index.`,
    alternates: { canonical: `${SITE_URL}/countries/${country.slug}` },
  };
}

export default async function CountryPage({ params }: Props) {
  const { slug } = await params;
  const country = find(slug);
  if (!country) notFound();
  const tickers = new Set(getAllCompanies({ country: slug }).map((c) => c.ticker));
  return (
    <CompanyCollection
      title={country.name}
      intro={`Independent authors have written about ${country.count} ${country.count === 1 ? 'company' : 'companies'} based here.`}
      rows={getIdeaRows().filter((r) => tickers.has(r.ticker))}
    />
  );
}
