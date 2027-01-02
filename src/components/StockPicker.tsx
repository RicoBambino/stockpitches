'use client';

import { useId } from 'react';
import type { StockOption } from '@/lib/portfolio';

/** A ticker box that suggests the stocks we cover. The browser's own list keeps it fast and accessible. */
export function StockPicker({
  label,
  stocks,
  value,
  onChange,
  hideLabel = false,
}: {
  label: string;
  stocks: StockOption[];
  value: string;
  onChange: (value: string) => void;
  hideLabel?: boolean;
}) {
  const id = useId();
  return (
    <label className="field">
      <span className={hideLabel ? 'visually-hidden' : undefined}>{label}</span>
      <input
        className="input-control"
        list={id}
        required
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        placeholder="Ticker, such as LKQ"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <datalist id={id}>
        {stocks.map((s) => (
          <option key={s.ticker} value={s.ticker}>
            {s.name}
          </option>
        ))}
      </datalist>
    </label>
  );
}

/** Accepts a ticker in any case, or the company name typed in full. */
export const findStock = <T extends StockOption>(stocks: T[], text: string): T | undefined => {
  const q = text.trim().toLowerCase().replace(/^\$/, '');
  return stocks.find((s) => s.ticker.toLowerCase() === q) ?? stocks.find((s) => s.name.toLowerCase() === q);
};
