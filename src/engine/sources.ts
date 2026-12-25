export interface FeedSource {
  id: string;
  authorId: string;
  authorSlug: string;
  authorName: string;
  authorFirm: string;
  rssUrl: string;
  websiteUrl: string;
  sourceType: 'Fund Letter' | 'Write-up' | 'Interview';
  defaultStyle: string;
  isPaywalled: boolean;
}

/**
 * Verified public equity research RSS feeds.
 * STRICT RULE: Every feed maps 1:1 to its true author and publisher record in `stockpitches.authors`.
 */
export const PUBLIC_RESEARCH_FEEDS: FeedSource[] = [
  {
    id: 'feed-yavb',
    authorId: 'auth-yavb',
    authorSlug: 'yet-another-value-blog',
    authorName: 'Andrew Walker',
    authorFirm: 'Yet Another Value Blog',
    rssUrl: 'https://www.yetanothervalueblog.com/feed',
    websiteUrl: 'https://www.yetanothervalueblog.com',
    sourceType: 'Write-up',
    defaultStyle: 'Special Situations',
    isPaywalled: false,
  },
  {
    id: 'feed-value-dont-lie',
    authorId: 'auth-value-dont-lie',
    authorSlug: 'value-dont-lie',
    authorName: "Value Don't Lie",
    authorFirm: "Value Don't Lie",
    rssUrl: 'https://www.valuedontlie.com/feed',
    websiteUrl: 'https://www.valuedontlie.com',
    sourceType: 'Write-up',
    defaultStyle: 'Deep Value',
    isPaywalled: false,
  },
  {
    id: 'feed-clark-street-value',
    authorId: 'auth-clark-street-value',
    authorSlug: 'clark-street-value',
    authorName: 'Clark Street Value',
    authorFirm: 'Clark Street Value',
    rssUrl: 'https://clarkstreetvalue.blogspot.com/feeds/posts/default?alt=rss',
    websiteUrl: 'https://clarkstreetvalue.blogspot.com',
    sourceType: 'Write-up',
    defaultStyle: 'Special Situations',
    isPaywalled: false,
  },
  {
    id: 'feed-the-bear-cave',
    authorId: 'auth-the-bear-cave',
    authorSlug: 'the-bear-cave',
    authorName: 'Edwin Dorsey',
    authorFirm: 'The Bear Cave',
    rssUrl: 'https://thebearcave.substack.com/feed',
    websiteUrl: 'https://thebearcave.substack.com',
    sourceType: 'Write-up',
    defaultStyle: 'Short Ideas & Debate',
    isPaywalled: true,
  },
];
