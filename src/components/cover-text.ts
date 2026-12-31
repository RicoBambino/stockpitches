import styles from './DividendCard.module.css';

export const COVER_TEXT = {
  covered: { word: 'Covered', tone: 'up' },
  thin: { word: 'Little to spare', tone: styles.thin },
  short: { word: 'Not covered', tone: 'down' },
} as const;
