import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ExternalLink } from 'lucide-react';
import { getAllAuthors, getAuthorBySlug, getPitchesForAuthor } from '@/lib/repository';
import { formatDateShort, formatSignedPct, SITE_URL, withReferralUtm } from '@/lib/format';

export function generateStaticParams() {
  return getAllAuthors().map((a) => ({ slug: a.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const author = getAuthorBySlug(slug);
  if (!author) return { title: 'Author Not Found' };
  return {
    title: `${author.firm} (${author.name}) Stock Pitches & Track Record`,
    description: `Browse ${author.pitchCount} verified stock pitches by ${author.name} (${author.firm}). Measured from next trading day open against IWM/SPY benchmark.`,
    alternates: { canonical: `${SITE_URL}/authors/${author.slug}` },
  };
}

export default async function AuthorDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const author = getAuthorBySlug(slug);
  if (!author) notFound();
  const pitches = getPitchesForAuthor(author.id);
  const lowSample = author.pitchCount < 10;

  return (
    <div className="container page-shell">
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Database</Link>
        <span>/</span>
        <Link href="/authors">Authors &amp; Funds</Link>
        <span>/</span>
        <strong style={{ color: 'var(--text-primary)' }}>{author.firm}</strong>
      </nav>

      <header className="dossier-header-card">
        <div className="dossier-header-top">
          <div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <span className="pill pill-outline">{author.authorType}</span>
              {lowSample && (
                <span className="pill pill-amber">
                  Small sample (n = {author.pitchCount})
                </span>
              )}
            </div>
            <h1 className="dossier-title">{author.firm}</h1>
            <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 8 }}>{author.name}</div>
            <p style={{ margin: 0, color: 'var(--text-secondary)', maxWidth: 680 }}>{author.bio}</p>
          </div>
          {author.websiteUrl && (
            <a
              href={withReferralUtm(author.websiteUrl)}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary"
            >
              Visit Source <ExternalLink size={14} />
            </a>
          )}
        </div>

        <div className="dossier-metrics-grid" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
          <div className="stat-cell">
            <div className="stat-cell-label">Hit Rate (Beat Bench)</div>
            <div className="stat-cell-val mono">{author.hitRatePct.toFixed(1)}%</div>
          </div>
          <div className="stat-cell">
            <div className="stat-cell-label">Average Return (T+1 Open)</div>
            <div
              className="stat-cell-val mono"
              style={{
                color:
                  author.avgReturnPct >= 0 ? 'var(--accent-emerald)' : 'var(--accent-crimson)',
              }}
            >
              {formatSignedPct(author.avgReturnPct)}
            </div>
          </div>
          <div className="stat-cell">
            <div className="stat-cell-label">Avg Alpha vs. Benchmark</div>
            <div
              className="stat-cell-val mono"
              style={{
                color:
                  author.avgAlphaPct >= 0 ? 'var(--accent-emerald)' : 'var(--accent-crimson)',
              }}
            >
              {formatSignedPct(author.avgAlphaPct)}
            </div>
          </div>
          <div className="stat-cell">
            <div className="stat-cell-label">Top Tracked Call</div>
            <div className="stat-cell-val mono">
              {author.bestCallTicker} ({formatSignedPct(author.bestCallReturnPct)})
            </div>
          </div>
        </div>
      </header>

      <section className="dossier-card">
        <h2>Verified Stock Pitches ({pitches.length})</h2>
        {pitches.map((pitch) => (
          <article key={pitch.id} className="pitch-card">
            <div className="pitch-card-head">
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  <Link href={`/stocks/${pitch.companyTicker.toLowerCase()}`} className="ticker-badge">
                    {pitch.companyTicker}
                  </Link>
                  <span
                    className={`pill ${
                      pitch.stance === 'short'
                        ? 'pill-crimson'
                        : pitch.stance === 'watch'
                          ? 'pill-amber'
                          : 'pill-emerald'
                    }`}
                  >
                    {pitch.stance.toUpperCase()}
                  </span>
                  <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                    {formatDateShort(pitch.publishedAt)}
                  </span>
                </div>
                <h3 className="pitch-card-title">
                  <Link href={`/stocks/${pitch.companyTicker.toLowerCase()}`}>{pitch.title}</Link>
                </h3>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span
                  className={`pill mono ${pitch.alphaPct >= 0 ? 'pill-emerald' : 'pill-crimson'}`}
                >
                  {formatSignedPct(pitch.alphaPct)} α
                </span>
                <a
                  href={withReferralUtm(pitch.canonicalUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-ghost btn-sm"
                  title="Read original pitch"
                >
                  <ExternalLink size={13} />
                </a>
              </div>
            </div>
            <p style={{ margin: '8px 0 0', color: 'var(--text-secondary)', fontSize: 14 }}>
              {pitch.summary}
            </p>
          </article>
        ))}
      </section>

      <div
        className="panel-light"
        style={{
          marginTop: 20,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
          fontSize: 13,
          color: 'var(--text-secondary)',
        }}
      >
        <span>
          <strong>Are you {author.name} ({author.firm})?</strong> StockPitches.com is an independent
          research index sending referral traffic to your publication. Claim this profile, update
          attribution, or request removal within 24 hours.
        </span>
        <Link href="/terms#author-removal" className="btn btn-secondary btn-sm">
          Claim Profile or Request Removal
        </Link>
      </div>
    </div>
  );
}
