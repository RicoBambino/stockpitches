import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <div className="container page-shell">
      <header className="page-head">
        <h1>We do not have that page</h1>
        <p>
          If you were looking for a stock, please check the ticker. We can look up almost anything listed on a US exchange.
        </p>
      </header>
      <p style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
        <Link href="/#ideas" className="btn btn-primary">
          Search the ideas
        </Link>
        <Link href="/portfolio" className="btn btn-secondary">
          Open my portfolio
        </Link>
      </p>
    </div>
  );
}
