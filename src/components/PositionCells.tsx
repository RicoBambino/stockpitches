'use client';

import styles from './PositionCells.module.css';

/** Saves when the reader leaves the box, so a half-typed number is never stored. */
export function NumberCell({
  label,
  value,
  onSave,
}: {
  label: string;
  value: number | null;
  onSave: (v: number | null) => void;
}) {
  return (
    <input
      key={value ?? 'empty'}
      className={`input-control ${styles.cell}`}
      aria-label={label}
      type="number"
      min="0"
      step="any"
      inputMode="decimal"
      placeholder="Add"
      defaultValue={value ?? ''}
      onBlur={(e) => {
        const n = e.target.value === '' ? null : Number(e.target.value);
        if (n !== value && (n === null || n > 0)) onSave(n);
      }}
    />
  );
}

const EARLIEST = '1970-01-01';

export function DateCell({ label, value, onSave }: { label: string; value: string | null; onSave: (v: string | null) => void }) {
  return (
    <input
      key={value ?? 'empty'}
      className={`input-control ${styles.cell}`}
      aria-label={label}
      type="date"
      min={EARLIEST}
      defaultValue={value ?? ''}
      onBlur={(e) => {
        const day = e.target.value || null;
        const today = new Date().toLocaleDateString('en-CA');
        if (day !== value && (day === null || (day >= EARLIEST && day <= today))) onSave(day);
      }}
    />
  );
}
