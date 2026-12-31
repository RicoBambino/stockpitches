import { redirect } from 'next/navigation';
import { getReviewYears } from '@/lib/repository';

/** A link that always leads to the newest year. */
export default function ReviewPage() {
  const [newest] = getReviewYears();
  redirect(newest ? `/review/${newest}` : '/authors');
}
