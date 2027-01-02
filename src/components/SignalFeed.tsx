'use client';

import { useState } from 'react';
import { EVENT_LABELS, type EventType, type FeedEvent } from '@/engine/events';
import { EventFeed } from '@/components/EventFeed';

const PAGE = 25;

export function SignalFeed({ events }: { events: FeedEvent[] }) {
  const [type, setType] = useState<EventType | 'all'>('all');
  const [shown, setShown] = useState(PAGE);
  const types = (Object.keys(EVENT_LABELS) as EventType[]).filter((t) => events.some((e) => e.type === t));
  const list = type === 'all' ? events : events.filter((e) => e.type === type);
  return (
    <>
      <div className="segmented" role="group" aria-label="Show">
        {(['all', ...types] as const).map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={type === t}
            onClick={() => {
              setType(t);
              setShown(PAGE);
            }}
          >
            {t === 'all' ? 'Everything' : EVENT_LABELS[t]}
          </button>
        ))}
      </div>
      <EventFeed events={list.slice(0, shown)} />
      {shown < list.length && (
        <button type="button" className="btn btn-secondary" onClick={() => setShown(shown + PAGE)}>
          Show older signals
        </button>
      )}
    </>
  );
}
