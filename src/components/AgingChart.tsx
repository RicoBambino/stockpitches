'use client';

import { useState } from 'react';
import type { AgingCurve } from '@/engine/aging';
import { LineChart } from '@/components/LineChart';

export function AgingChart({ curves }: { curves: (AgingCurve & { label: string })[] }) {
  const [open, setOpen] = useState(Math.min(1, curves.length - 1));
  const curve = curves[open];
  return (
    <div className="card">
      <div className="segmented" role="group" aria-label="Period" style={{ marginBottom: 16 }}>
        {curves.map((c, i) => (
          <button key={c.label} type="button" aria-pressed={i === open} onClick={() => setOpen(i)}>
            {c.label}
          </button>
        ))}
      </div>
      <LineChart
        key={curve.sessions}
        label={`Result against the index over ${curve.label}`}
        sessions
        height={300}
        dates={curve.average.map((_, i) => `day-${i}`)}
        series={[
          { label: 'Average call', color: 'var(--series-1)', values: curve.average },
          { label: 'Middle call', color: 'var(--series-2)', values: curve.middle },
        ]}
      />
      <p className="muted small" style={{ marginBottom: 0 }}>
        {curve.calls} calls have lasted {curve.label}. The average is pulled by a few large moves. Half of the calls did better
        than the middle one, and half did worse.
      </p>
    </div>
  );
}
