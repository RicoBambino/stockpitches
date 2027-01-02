import { redirect } from 'next/navigation';
import { getLeadingReview } from '@/lib/repository';

/** A link that always leads to the newest year with enough calls to look back on. */
export default function ReviewPage() {
  const review = getLeadingReview();
  redirect(review ? `/review/${review.year}` : '/authors');
}
