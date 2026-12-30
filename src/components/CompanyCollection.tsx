import Link from 'next/link';
import type { IdeaRow } from '@/lib/ideas';
import { Ledger } from '@/components/Ledger';

/** Shared layout for the sector, country and theme pages. */
export function CompanyCollection({ title, intro, rows }: { title: string; intro: string; rows: IdeaRow[] }) {
  const calls = rows.filter((r) => r.direction);
  const scored = calls.filter((r) => r.status === 'scored');
  const ahead = scored.filter((r) => r.alphaPct! > 0).length;
  return (
    <div className="container page-shell">
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/#ideas">Ideas</Link>
        <span aria-hidden="true">/</span>
        <span>{title}</span>
      </nav>
      <header className="page-head">
        <h1>{title} stock pitches</h1>
        <p>
          {intro} {scored.length > 0 && `${ahead} of ${scored.length} scored calls are ahead of the index.`}
        </p>
      </header>
      {rows.length ? <Ledger rows={rows} /> : <div className="empty">No author we track has written about one yet.</div>}
    </div>
  );
}
