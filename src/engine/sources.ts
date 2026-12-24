export interface FeedSource {
  id: string;
  name: string;
  authorSlug: string;
  authorName: string;
  authorFirm: string;
  rssUrl: string;
  sourceType: 'Fund Letter' | 'Write-up' | 'Interview';
  defaultStyle: string;
  isPaywalled: boolean;
}

export const PUBLIC_RESEARCH_FEEDS: FeedSource[] = [
  {
    id: 'feed-yavb',
    name: 'Yet Another Value Blog',
    authorSlug: 'yet-another-value-blog',
    authorName: 'Andrew Walker',
    authorFirm: 'Yet Another Value Blog',
    rssUrl: 'https://www.yetanothervalueblog.com/feed',
    sourceType: 'Write-up',
    defaultStyle: 'Special Situations',
    isPaywalled: false,
  },
  {
    id: 'feed-bireme',
    name: 'Bireme Capital',
    authorSlug: 'bireme-capital',
    authorName: 'Evan Tindell',
    authorFirm: 'Bireme Capital',
    rssUrl: 'https://biremecapital.substack.com/feed',
    sourceType: 'Fund Letter',
    defaultStyle: 'Quality Compounders',
    isPaywalled: false,
  },
  {
    id: 'feed-bear-cave',
    name: 'Forensic Short Desk',
    authorSlug: 'forensic-short-desk',
    authorName: 'Forensic Short Desk',
    authorFirm: 'Skeptical Equity Research',
    rssUrl: 'https://thebearcave.substack.com/feed',
    sourceType: 'Write-up',
    defaultStyle: 'Short Ideas & Debate',
    isPaywalled: true,
  },
  {
    id: 'feed-compound-quality',
    name: 'Nordic Compounders Research',
    authorSlug: 'compound-quality-research',
    authorName: 'Henrik Lindqvist',
    authorFirm: 'Nordic Compounders Research',
    rssUrl: 'https://compoundingquality.substack.com/feed',
    sourceType: 'Write-up',
    defaultStyle: 'Quality Compounders',
    isPaywalled: false,
  },
];

export const YAHOO_SYMBOL_MAP: Record<string, string> = {
  WISE: 'WISE.L',
  CSU: 'CSU.TO',
  MELI: 'MELI',
  IBKR: 'IBKR',
  EVO: 'EVO.ST',
  KSPI: 'KSPI',
  XPEL: 'XPEL',
  CPRT: 'CPRT',
  GAW: 'GAW.L',
  '7974': '7974.T',
  FICO: 'FICO',
  DNP: 'DNP.WA',
  NU: 'NU',
  KNSL: 'KNSL',
  BN: 'BN',
  JDG: 'JDG.L',
  ADYEN: 'ADYEN.AS',
  'VIT-B': 'VIT-B.ST',
  AZO: 'AZO',
  DUOL: 'DUOL',
  BE: 'BE',
  TSLA: 'TSLA',
};
