'use client';

import { Download } from 'lucide-react';
import { usePro } from '@/context/ProContext';
import styles from './account.module.css';

const FILES = [
  { path: 'calls', name: 'Calls', what: 'Every call with its result against the index' },
  { path: 'authors', name: 'Scoreboard', what: 'Track records, hit rates and sample sizes' },
  { path: 'events', name: 'Signals', what: 'Everything that changed, by date' },
  { path: 'setups', name: 'Setups', what: 'Every row of every setup' },
];

export function Downloads() {
  return (
    <section className={`card ${styles.block}`}>
      <h2>Spreadsheets</h2>
      <p className={styles.text}>CSV files that open in Excel, Numbers or Google Sheets. They hold returns, not share prices.</p>
      <ul className={styles.files}>
        {FILES.map((f) => (
          <li key={f.path}>
            <a href={`/api/v1/${f.path}?format=csv`} download>
              <Download size={17} aria-hidden="true" />
              <span>
                <strong>{f.name}</strong>
                <span className="muted small">{f.what}</span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Lets the owner try the files while looking at the site as a subscriber. */
export function PreviewDownloads() {
  return usePro().isPro ? <Downloads /> : null;
}
