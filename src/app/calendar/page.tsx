import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CalendarList } from '@/components/CalendarList';
import { SITE_URL } from '@/lib/format';
import { getCalendar, getLiveStore } from '@/lib/repository';

export const metadata: Metadata = {
  title: 'Calendar',
  description:
    'When the companies people are writing about should report next, and when each call reaches three months, six months or a year.',
  alternates: { canonical: `${SITE_URL}/calendar` },
};

export default function CalendarPage() {
  return (
    <div className="container page-shell">
      <header className="page-head">
        <h1>What comes next?</h1>
        <p>When companies should report, when authors said something would happen, and when each call reaches its next milestone.</p>
      </header>
      <Suspense fallback={<div className="card muted" style={{ minHeight: '100vh' }}>Loading the calendar</div>}>
        <CalendarList items={getCalendar()} asOf={getLiveStore().lastUpdatedAt} />
      </Suspense>
    </div>
  );
}
