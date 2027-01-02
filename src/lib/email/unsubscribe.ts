import { SITE_URL } from '@/lib/format';

/** `weekly` is the public list. The other two are switches on a reader's account. */
export const UNSUBSCRIBE_LISTS = ['weekly', 'digest', 'alerts'] as const;
export type UnsubscribeList = (typeof UNSUBSCRIBE_LISTS)[number];

export const unsubscribeUrl = (list: UnsubscribeList, token: string) =>
  `${SITE_URL}/api/newsletter/unsubscribe?list=${list}&token=${encodeURIComponent(token)}`;
