import { getPendingPitches } from '@/lib/repository';

/** Lists the posts that wait for a person, with the lines to paste into REVIEWED_POSTS. */
const waiting = getPendingPitches();
if (!waiting.length) console.log('Nothing is waiting for review.');
for (const p of waiting) {
  console.log(`${p.companyTicker}  ${p.companyName}`);
  console.log(`  ${p.publishedAt.slice(0, 10)}  ${p.authorFirm}: ${p.title}`);
  console.log(`  ${p.supportingQuote.slice(0, 200)}`);
  console.log(`  ${p.canonicalUrl}`);
  console.log(`  '${p.id}': 'published', // or 'rejected'\n`);
}
if (waiting.length) {
  console.log(`${waiting.length} waiting. Add a line for each to REVIEWED_POSTS in src/data/editorial-overrides.ts.`);
}
