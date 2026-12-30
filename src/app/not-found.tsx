import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <div className="container page-shell">
      <header className="page-head">
        <h1>We do not have that page</h1>
        <p>
          If you were looking for a stock, no author we track has written about it yet. Add it to your portfolio and it will
          show up there when one does.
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
