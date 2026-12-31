import type { Metadata, Viewport } from 'next';
import { Instrument_Serif, Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import { InboxProvider } from '@/context/InboxContext';
import { ProProvider } from '@/context/ProContext';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { THEME_SCRIPT } from '@/lib/theme';
import { getCalls } from '@/lib/repository';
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

const DESCRIPTION =
  'We track public stock pitches from independent authors, measure each one against the index from the next market open, and check the numbers in later SEC filings.';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'StockPitches: every stock pitch, scored',
    template: '%s | StockPitches',
  },
  description: DESCRIPTION,
  openGraph: {
    type: 'website',
    siteName: SITE_NAME,
    url: SITE_URL,
    title: 'Every stock pitch, scored',
    description: DESCRIPTION,
  },
  twitter: { card: 'summary_large_image', title: 'Every stock pitch, scored', description: DESCRIPTION },
  robots: {
    index: process.env.NEXT_PUBLIC_ALLOW_INDEXING === 'true',
    follow: process.env.NEXT_PUBLIC_ALLOW_INDEXING === 'true',
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f7f6f2' },
    { media: '(prefers-color-scheme: dark)', color: '#0e131b' },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const ribbon = getCalls()
    .filter((c) => c.status === 'scored')
    .slice(0, 12)
    .map((c) => ({
      id: c.id,
      slug: c.companySlug,
      ticker: c.ticker,
      direction: c.direction,
      alphaPct: c.alphaPct!,
    }));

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
      // The script below may set the reader's own choice before React starts.
      suppressHydrationWarning
    >
      <body>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
        <ProProvider>
          <InboxProvider>
            <SiteHeader ribbon={ribbon} />
            <main id="main">{children}</main>
            <SiteFooter />
          </InboxProvider>
        </ProProvider>
      </body>
    </html>
  );
}
