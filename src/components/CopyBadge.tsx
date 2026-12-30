'use client';

import { useState } from 'react';

export function CopyBadge({ slug, firm, siteUrl }: { slug: string; firm: string; siteUrl: string }) {
  const [copied, setCopied] = useState(false);
  const code = `<a href="${siteUrl}/authors/${slug}"><img src="${siteUrl}/api/badge/${slug}" alt="${firm} track record on StockPitches" width="320" height="76"></a>`;
  return (
    <div>
      <p>Show your record on your own site. The badge updates by itself, in good times and bad.</p>
      <p>
        {/* eslint-disable-next-line @next/next/no-img-element -- an SVG served by our own route */}
        <img src={`/api/badge/${slug}`} alt={`${firm} track record badge`} width={320} height={76} />
      </p>
      <button
        type="button"
        className="btn btn-secondary"
        onClick={async () => {
          await navigator.clipboard.writeText(code);
          setCopied(true);
        }}
      >
        {copied ? 'Copied' : 'Copy the embed code'}
      </button>
    </div>
  );
}
