import type { ReactNode } from 'react';

export function TextPage({ title, intro, children }: { title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <div className="container page-shell">
      <header className="page-head">
        <h1>{title}</h1>
        {intro && <p>{intro}</p>}
      </header>
      <div className="prose">{children}</div>
    </div>
  );
}
