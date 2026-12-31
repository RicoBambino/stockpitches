'use client';

import { useState } from 'react';
import { Check, Download, Link2, Share2 } from 'lucide-react';
import styles from './ShareCard.module.css';

/** Shows exactly what gets shared, then offers the picture and the link. */
export function ShareCard({
  heading,
  card,
  file,
  title,
  text,
  note,
}: {
  heading: string;
  /** Address of the picture. */
  card: string;
  file: string;
  title: string;
  text: string;
  note: string;
}) {
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(window.location.href.split('?')[0]);
      setCopied('yes');
    } catch {
      setCopied('failed');
    }
  }

  async function share() {
    // Not every browser has a share sheet, so the link is copied where there is none.
    if (!navigator.share) return copy();
    await navigator.share({ title, text, url: window.location.href.split('?')[0] }).catch(() => undefined);
  }

  return (
    <section className={`card ${styles.share}`}>
      <h2>{heading}</h2>
      {/* Drawn on request at its final size, so there is nothing for the image optimizer to do. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={card} width={1200} height={630} alt={text} loading="lazy" />
      <div className={styles.buttons}>
        <button type="button" className="btn btn-primary" onClick={share}>
          <Share2 size={15} aria-hidden="true" /> Share
        </button>
        <button type="button" className="btn btn-secondary" onClick={copy}>
          {copied === 'yes' ? <Check size={15} aria-hidden="true" /> : <Link2 size={15} aria-hidden="true" />}
          {copied === 'yes' ? 'Copied' : 'Copy link'}
        </button>
        <a className="btn btn-secondary" href={card} download={file}>
          <Download size={15} aria-hidden="true" /> Save image
        </a>
      </div>
      <p className="muted small" role="status">
        {copied === 'failed' ? 'Your browser did not let us copy. Use the address bar.' : note}
      </p>
    </section>
  );
}
