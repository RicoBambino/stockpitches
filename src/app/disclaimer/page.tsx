import type { Metadata } from 'next';
import { SITE_URL } from '@/lib/format';
import { TextPage } from '@/components/TextPage';

export const metadata: Metadata = {
  title: 'Disclaimer',
  alternates: { canonical: `${SITE_URL}/disclaimer` },
};

export default function DisclaimerPage() {
  return (
    <TextPage title="Disclaimer" intro="StockPitches is a publisher. It reports what others have said about stocks and what happened next.">
      <h2>Not investment advice</h2>
      <p>
        We are not a registered investment adviser, broker or dealer. Every reader sees the same information, and nothing here
        takes your finances, goals or tolerance for risk into account. Adding stocks to a portfolio filters what you see. It
        does not make any of it a recommendation to you.
      </p>
      <h2>Returns are hypothetical</h2>
      <p>
        Returns on this site are calculated from published prices. Nobody traded them. They leave out taxes, most trading
        costs and the cost of borrowing shares, and real results would have been different. Past results do not predict future
        ones.
      </p>
      <h2>Stocks can lose all their value</h2>
      <p>
        Small companies carry more risk than large ones, and a short position can lose more than you put in. Read the original
        post and the company’s filings, and talk to a qualified adviser before you act.
      </p>
      <h2>Data can be wrong</h2>
      <p>
        Prices, filings and our reading of a post can contain mistakes. The information is provided as is. We publish what we
        fix in the corrections log.
      </p>
      <h2>Authors</h2>
      <p>
        Authors listed here have not endorsed StockPitches and are not affiliated with it. They may own the stocks they write
        about.
      </p>
    </TextPage>
  );
}
