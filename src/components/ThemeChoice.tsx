'use client';

import { useId, useSyncExternalStore } from 'react';
import { isTheme, THEME_KEY, THEMES, type Theme } from '@/lib/theme';
import styles from './ThemeChoice.module.css';

const LABELS: Record<Theme, string> = { device: 'Match device', light: 'Light', dark: 'Dark' };
const CHANGED = 'stockpitches-theme';

function read(): Theme {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return isTheme(saved) ? saved : 'device';
  } catch {
    return 'device';
  }
}

function apply(theme: Theme) {
  if (theme === 'device') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
}

/** `storage` fires in the reader's other tabs, so they change along. */
function subscribe(onChange: () => void) {
  const sync = () => {
    apply(read());
    onChange();
  };
  window.addEventListener('storage', sync);
  window.addEventListener(CHANGED, sync);
  return () => {
    window.removeEventListener('storage', sync);
    window.removeEventListener(CHANGED, sync);
  };
}

function choose(theme: Theme) {
  try {
    if (theme === 'device') localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Storage is blocked. There is nowhere to keep the choice, so the device keeps deciding.
  }
  window.dispatchEvent(new Event(CHANGED));
}

export function ThemeChoice() {
  const name = useId();
  const theme = useSyncExternalStore<Theme>(subscribe, read, () => 'device');
  return (
    <fieldset className={styles.choice}>
      <legend>Appearance</legend>
      <div>
        {THEMES.map((t) => (
          <label key={t}>
            <input type="radio" name={name} checked={theme === t} onChange={() => choose(t)} />
            <span>{LABELS[t]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
