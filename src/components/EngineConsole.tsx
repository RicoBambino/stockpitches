'use client';

import React, { useState } from 'react';
import { CheckCircle2, Cpu, Play, RefreshCw } from 'lucide-react';
import type { EngineRun } from '@/lib/types';
import { formatDateShort } from '@/lib/format';

export function EngineConsole({ initialRuns }: { initialRuns: EngineRun[] }) {
  const [runs, setRuns] = useState<EngineRun[]>(initialRuns);
  const [running, setRunning] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  async function triggerEngine() {
    setRunning(true);
    setBanner(null);
    try {
      const res = await fetch('/api/cron/run-engine', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await res.json();
      if (data?.run) {
        setRuns((prev) => [data.run, ...prev]);
        setBanner(
          `Autonomous run completed in ${(data.run.durationMs / 1000).toFixed(1)}s — ${data.run.logSummary}`
        );
      } else {
        setBanner(data?.error || 'Engine trigger returned no run payload.');
      }
    } catch {
      setBanner('Failed to reach /api/cron/run-engine.');
    } finally {
      setRunning(false);
    }
  }

  return (
    <div>
      <div
        className="panel-dark"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 16,
          marginBottom: 22,
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <Cpu size={18} color="#34d399" />
            <strong style={{ fontSize: 16 }}>Autonomous Pipeline Controller</strong>
            <span className="pill pill-emerald">Cron: Every 6 Hours</span>
          </div>
          <div style={{ fontSize: 13.5, color: '#94a3b8' }}>
            Polls RSS/Substack research feeds, checks live Yahoo Finance quotes &amp; SEC EDGAR
            filings, synthesizes consensus dossiers, and recomputes all 4-pillar Conviction Scores.
          </div>
        </div>
        <button
          type="button"
          className="btn btn-emerald"
          onClick={triggerEngine}
          disabled={running}
        >
          {running ? <RefreshCw size={15} /> : <Play size={15} />}
          {running ? 'Running Pipeline…' : 'Run Engine Now'}
        </button>
      </div>

      {banner && (
        <div
          className="panel-light"
          style={{
            marginBottom: 20,
            borderColor: '#a7f3d0',
            background: '#ecfdf5',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            fontSize: 13.5,
          }}
        >
          <CheckCircle2 size={18} color="var(--accent-emerald)" />
          <span>{banner}</span>
        </div>
      )}

      <div className="table-card">
        <table className="data-table">
          <thead>
            <tr>
              <th>Run Timestamp</th>
              <th>Trigger</th>
              <th>Status</th>
              <th className="num">Sources</th>
              <th className="num">New Pitches</th>
              <th className="num">Quotes</th>
              <th className="num">Scores</th>
              <th className="num">Duration</th>
            </tr>
          </thead>
          <tbody>
            {runs.map((run) => (
              <tr key={run.id}>
                <td>
                  <div className="mono" style={{ fontWeight: 600 }}>
                    {formatDateShort(run.startedAt)}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', maxWidth: 420 }}>
                    {run.logSummary}
                  </div>
                </td>
                <td>
                  <span className="pill pill-outline mono">{run.triggerSource}</span>
                </td>
                <td>
                  <span
                    className={`pill ${
                      run.status === 'completed' ? 'pill-emerald' : 'pill-crimson'
                    }`}
                  >
                    {run.status}
                  </span>
                </td>
                <td className="num mono">{run.sourcesScanned}</td>
                <td className="num mono">{run.pitchesInserted}</td>
                <td className="num mono">{run.pricesUpdated}</td>
                <td className="num mono">{run.scoresRecomputed}</td>
                <td className="num mono">{(run.durationMs / 1000).toFixed(1)}s</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
