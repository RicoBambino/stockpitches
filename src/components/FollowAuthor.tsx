'use client';

import { Check, Plus } from 'lucide-react';
import { usePro } from '@/context/ProContext';

export function FollowAuthor({ slug, firm }: { slug: string; firm: string }) {
  const { follows, toggleFollow } = usePro();
  const on = follows(slug);
  return (
    <button
      type="button"
      className={`btn ${on ? 'btn-secondary' : 'btn-primary'}`}
      aria-pressed={on}
      aria-label={on ? `Stop following ${firm}` : `Follow ${firm}`}
      onClick={() => toggleFollow(slug)}
    >
      {on ? <Check size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
      {on ? 'Following' : 'Follow'}
    </button>
  );
}
