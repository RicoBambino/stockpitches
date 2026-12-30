'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Check, Plus } from 'lucide-react';
import { usePro } from '@/context/ProContext';

export function AddToPortfolio({ ticker }: { ticker: string }) {
  const { isHeld, addPosition, removePosition, limits } = usePro();
  const [full, setFull] = useState(false);
  const held = isHeld(ticker);

  if (full && !held) {
    return (
      <p className="small" role="status" style={{ maxWidth: 220, margin: 0 }}>
        Your free portfolio holds {limits.positions} stocks.{' '}
        <Link href="/pricing" className="text-link">
          See Pro
        </Link>
      </p>
    );
  }
  return (
    <button
      type="button"
      className={`btn ${held ? 'btn-secondary' : 'btn-primary'}`}
      aria-pressed={held}
      onClick={() => (held ? removePosition(ticker) : setFull(addPosition(ticker) === 'limit'))}
    >
      {held ? <Check size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
      {held ? 'In your portfolio' : 'Add to portfolio'}
    </button>
  );
}
