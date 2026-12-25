import type { Metadata } from 'next';
import { Instrument_Serif, Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import { ProProvider } from '@/context/ProContext';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { getAllCompanies } from '@/lib/repository';
import { SITE_NAME, SITE_URL } from '@/lib/format';

const instrumentSerif = Instrument_Serif({
  weight: '400',
  subsets: ['latin'],
  variable: '--font-serif',
  display: 'swap',
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'StockPitches.com — Global Stock Pitches Database & Autonomous Conviction Rankings',
    template: '%s | StockPitches.com',
  },
  description:
    'Search curated fund manager stock pitches, track performance and alpha since pitch date vs. the S&P 500, and discover the highest-conviction stocks ranked by our autonomous research engine.',
  keywords: [
    'stock pitches',
    'stock pitch database',
    'hedge fund stock pitches',
    'investment thesis database',
    'best stocks research',
    'value investing write-ups',
    'fund manager letters',
  ],
  openGraph: {
    type: 'website',
    siteName: SITE_NAME,
    url: SITE_URL,
    title: 'StockPitches.com — Global Stock Pitches Database & Conviction Engine',
    description:
      'Every top fund manager stock pitch, verified against SEC filings and live S&P 500 alpha.',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'StockPitches.com — Autonomous Stock Pitch Intelligence',
    description:
      'Search global stock pitches, track author alpha, and rank the highest-conviction equities automatically.',
  },
  robots: {
    index: process.env.NEXT_PUBLIC_ALLOW_INDEXING === 'true',
    follow: process.env.NEXT_PUBLIC_ALLOW_INDEXING === 'true',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const topMovers = getAllCompanies({ sort: 'conviction' }).slice(0, 8);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: SITE_NAME,
    url: SITE_URL,
    potentialAction: {
      '@type': 'SearchAction',
      target: `${SITE_URL}/?q={search_term_string}`,
      'query-input': 'required name=search_term_string',
    },
  };

  return (
    <html
      lang="en"
      className={`${instrumentSerif.variable} ${plusJakarta.variable} ${jetbrainsMono.variable}`}
    >
      <body>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <ProProvider>
          <SiteHeader topMovers={topMovers} />
          <main>{children}</main>
          <SiteFooter />
        </ProProvider>
      </body>
    </html>
  );
}
