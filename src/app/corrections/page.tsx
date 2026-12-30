import type { Metadata } from 'next';
import { formatDay, SITE_URL } from '@/lib/format';
import { TextPage } from '@/components/TextPage';

export const metadata: Metadata = {
  title: 'Corrections',
  description: 'Every correction we have made to calls, returns and company figures, with what was wrong and what changed.',
  alternates: { canonical: `${SITE_URL}/corrections` },
};

const LOG: { date: string; title: string; items: string[] }[] = [
  {
    date: '2026-12-30',
    title: 'We rechecked every call and changed how several are scored',
    items: [
      'Link roundups, interviews and portfolio reviews had been scored as stock calls. They are now listed as other posts and no longer affect anyone’s record.',
      'Some posts were filed on the wrong side, long instead of short or the reverse. We reread them and corrected the side.',
      'Older calls had been given an entry price from the first day in our price history, not the day after the post. Those calls now show as not scored until we have the right price.',
      'Two posts by the same author about the same stock used to count as two calls. The second is now a follow-up.',
      'Results for shorts are now the index return minus the stock return. Before, the index return was subtracted from the gain on the short, which made shorts look worse when the market rose and better when it fell.',
      'Standard checks had been shown as if the author had made them. They are now labelled as ours.',
      'Some margins and growth rates were impossible, because the filings use different labels from year to year. We rebuilt how we read them and withhold any that still do not add up.',
      'We removed summaries that described agreement between authors when only one had written about the stock.',
    ],
  },
  {
    date: '2026-12-24',
    title: 'Sample data removed',
    items: [
      'We removed 32 placeholder pitches and the made-up index curves from the first version of the site, and replaced them with real posts and daily prices.',
    ],
  },
];

export default function CorrectionsPage() {
  return (
    <TextPage
      title="Corrections"
      intro={
        <>
          When we get something wrong, we fix it and write it down here. If you spot a mistake, tell us at{' '}
          <a href="mailto:corrections@stockpitches.com" className="text-link">
            corrections@stockpitches.com
          </a>
          .
        </>
      }
    >
      {LOG.map((entry) => (
        <section key={entry.date}>
          <h2>{entry.title}</h2>
          <p className="muted small">
            <time dateTime={entry.date}>{formatDay(entry.date)}</time>
          </p>
          <ul>
            {entry.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>
      ))}
    </TextPage>
  );
}
