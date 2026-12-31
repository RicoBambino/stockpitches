/**
 * What authors said in their own posts: price targets, numbers to test, dates and exits. Read by hand from
 * the part anyone can open, keyed by pitch id. Every quote is copied word for word and kept short; the post
 * itself is always one click away. New posts are read by `src/engine/read-post.ts`.
 */
export type AuthorTest =
  /** Compared with every new report. With a `by` date it is a goal, graded once that date is here. */
  | {
      kind: 'figure';
      figure:
        'revenue_growth' | 'operating_margin' | 'gross_margin' | 'net_debt_ebitda' | 'growth_plus_cash_margin' | 'revenue_12m';
      op: '>=' | '<=';
      value: number;
    }
  /** Revenue in US$ millions over the four quarters that end in this calendar year. */
  | { kind: 'year_revenue'; year: number; op: '>=' | '<='; value: number }
  /** A formal notice that earlier accounts can no longer be relied on. */
  | { kind: 'restatement' };

export interface AuthorClaim {
  /** The claim in plain words. */
  says: string;
  quote: string;
  test?: AuthorTest;
  /** The day by which it should be true. */
  by?: string;
}

export interface AuthorTarget {
  kind: 'target' | 'best_case' | 'downside';
  /** Dollars per share. Either this or `upsidePct`. */
  low?: number;
  high?: number;
  /** When the author gave a percentage, we work the price out from our entry price. */
  upsidePct?: [number, number];
  by?: string;
  quote: string;
  /** Set when the view belongs to a guest, not to the author. */
  whose?: string;
}

export interface AuthorExit {
  says: string;
  quote: string;
}

export interface AuthorWords {
  targets?: AuthorTarget[];
  claims?: AuthorClaim[];
  exits?: AuthorExit[];
}

export const AUTHOR_WORDS: Record<string, AuthorWords> = {
  // Value Don’t Lie
  'p-real-lkq-vdl': {
    targets: [
      { kind: 'target', low: 26, high: 27, quote: 'gets me $26-27 per share or around 40% upside' },
      { kind: 'downside', low: 15, quote: 'Downside ($15 per share)' },
    ],
    claims: [
      {
        says: 'The North American business settles near $800 million of EBITDA',
        quote: 'I assume the NA business stabilizes around $800m EBITDA',
      },
    ],
  },
  'p-real-slgn-vdl': {
    targets: [{ kind: 'target', low: 44, high: 62, quote: 'I get a sum-of-the-parts valuation of $44-62 per share' }],
    claims: [
      { says: 'The packaging deal closes by the middle of 2027', quote: 'the deal closes mid-2027', by: '2027-09-30' },
      {
        says: 'Free cash flow of more than $4 a share each year from 2027 to 2029',
        quote: 'any FCF generated from 2027-2029 which should run $4+ per share annually',
        by: '2028-03-01',
      },
    ],
  },
  'p-real-snda-vdl': {
    targets: [
      { kind: 'target', low: 48, by: '2029-12-31', quote: 'I get $48 per share or 41% upside' },
      { kind: 'downside', low: 25, quote: 'At an 8% cap-rate, that works out to $25' },
    ],
    claims: [
      {
        says: 'Net operating income grows to $300 million by 2029',
        quote: '6% NOI growth annually from a current $254m run-rate to $300m by 2029',
        by: '2030-03-01',
      },
    ],
  },
  'p-rss-u6cbv6': {
    targets: [
      { kind: 'target', low: 68, by: '2028-12-31', quote: 'At 2x TBV = $68 per share (39% upside)' },
      { kind: 'downside', low: 38, quote: '$38 per share (-22% downside)' },
    ],
    claims: [
      {
        says: 'Return on tangible equity reaches 15% in 2027',
        quote: 'Assuming they hit the 15% ROTCE target in 2027',
        by: '2028-03-01',
      },
    ],
  },
  'p-rss-qc30x4': {
    targets: [
      { kind: 'target', low: 8.5, quote: 'that works out to $8.50 per share or 42% upside' },
      { kind: 'downside', low: 3.8, quote: '$3.80 per share (-37% downside)' },
    ],
    claims: [
      {
        says: 'In the bad case, EBITDA falls to $430 million in 2027',
        quote: 'EBITDA falls to $430m in 2027 (6% decline)',
        by: '2028-03-01',
      },
    ],
  },
  'p-rss-u6uhza': {
    claims: [
      {
        says: 'Debt stays under one year of EBITDA',
        quote: 'with <1x leverage and a $400m buyback authorization',
        test: { kind: 'figure', figure: 'net_debt_ebitda', op: '<=', value: 1 },
      },
    ],
  },
  'p-rss-noayem': {
    targets: [
      { kind: 'target', low: 120, quote: 'At 16x $7.50 FY27 EPS = $120 per share or 45% upside' },
      { kind: 'best_case', low: 143, quote: 'at 15x = $143 per share or 72% upside' },
    ],
    claims: [
      {
        says: 'Even 5% revenue growth is enough for the case to work',
        quote: 'Even a slower level of 5-6% revenue growth is quite good',
        test: { kind: 'figure', figure: 'revenue_growth', op: '>=', value: 5 },
      },
    ],
  },
  'p-rss-fxk5ue': {
    targets: [
      { kind: 'target', low: 118, quote: 'at 2.1x P/B = $118 per share or 40% upside' },
      { kind: 'downside', low: 73, quote: '$73 per share or 13% downside' },
    ],
  },

  // Clark Street Value
  'p-rss-m9gwsh': {
    claims: [
      {
        says: 'There were $132 million of cash at the end of September',
        quote: 'cash and cash equivalents of approximately $132.0 million',
      },
    ],
  },
  'p-rss-567tzr': {
    claims: [
      {
        says: 'Expects to wait until the second half of 2027 for sentiment to turn',
        quote: 'we probably need to get through to the back half of 2027 before sentiment shifts',
        by: '2027-12-31',
      },
      {
        says: 'In the good case, EBITDA is back at $300 million by 2028',
        quote: 'if we assume ADI can get back to $300MM in EBITDA by 2028',
        by: '2029-03-01',
      },
    ],
  },
  'p-real-whf-csv': {
    targets: [{ kind: 'target', low: 10.5, quote: 'Call it $10.50 liquidation value via a continuation fund' }],
  },
  'p-real-tcpc-csv': {
    targets: [{ kind: 'target', low: 5.25, quote: 'my blended average outcome of about $5.25 in value' }],
  },
  'p-rss-4di4y0': {
    claims: [
      {
        says: 'The wind-down is finished within two years',
        quote: 'the liquidation should be in its final stages and wrapped up within the next 1-2 years',
        by: '2028-11-10',
      },
    ],
  },
  'p-rss-2ipkju': {
    claims: [
      {
        says: 'Without a quick deal, shareholders could lose everything',
        quote: "if it doesn't get wrapped up fairly quickly, all equity could get wiped out",
      },
    ],
  },

  // Triple S Special Situations
  'p-rss-uzbyt4': {
    exits: [
      {
        says: 'Sold March 2027 calls at $0.50, so the gain stops there',
        quote: 'sold the March 2027 $0.50 calls against it for 10 cents',
      },
    ],
  },
  'p-rss-cevwkd': {
    targets: [{ kind: 'target', low: 12, by: '2027-07-31', quote: 'It pays $5 if CLPT gets back above $12' }],
    exits: [{ says: 'Holds an option spread that ends in July 2027', quote: 'I bought the July 2027 $7/$12 call spread' }],
  },
  'p-rss-yoqr3n': {
    claims: [{ says: 'The FDA decides by March 25, 2027', quote: 'provided a PDUFA of March 25, 2027', by: '2027-03-25' }],
    exits: [
      {
        says: 'Sold January 2028 calls at $5, so the gain stops there',
        quote: 'Buy UNCY stock and sell a $5 Jan 2028 call for $2',
      },
    ],
  },
  'p-rss-s5q5hj': {
    claims: [
      {
        says: 'The company is back on site by the end of 2026',
        quote: 'we currently anticipate returning to site by the end of 2026',
        by: '2026-12-31',
      },
      { says: 'First silver in late 2027', quote: 'The company is targeting first silver in late 2027', by: '2027-12-31' },
    ],
    exits: [
      { says: 'Holds an option spread that ends in December 2027', quote: 'long the Dec 2027 $5/$7.50 call spread at $0.40' },
    ],
  },
  'p-rss-ytvcox': {
    exits: [
      { says: 'Sold January calls at $2, so the gain stops there', quote: 'sold the January $2 calls against it for 40 cents' },
    ],
  },
  'p-rss-fk23st': {
    targets: [
      { kind: 'target', low: 8, quote: 'Using a reasonable 8X of guidance, it’s around $8/share' },
      { kind: 'best_case', low: 12, quote: 'it could be as high as 12X of guidance or $12' },
    ],
    claims: [
      {
        says: 'EBITDA of $225 to $250 million in 2026, before one-off costs',
        quote: 'guided to $225 to $250 million of adjusted EBITDA',
        by: '2027-03-01',
      },
    ],
  },

  // The Philosopher Investor
  'p-rss-6czgdi': {
    targets: [
      {
        kind: 'target',
        low: 52.7,
        high: 53.52,
        by: '2027-03-05',
        quote: "Target 1: $52.70, September's VAL, about 10% above the buy",
      },
    ],
    claims: [
      {
        says: 'Revenue of at least $1.275 billion in 2027, as the company guides',
        quote: 'Management guides 2027 revenue to $1.275 billion to $1.325 billion',
        test: { kind: 'year_revenue', year: 2027, op: '>=', value: 1275 },
        by: '2028-03-20',
      },
    ],
    exits: [
      { says: 'Out after a close under $46.22', quote: 'Stop: a daily close under $46.22' },
      { says: 'Whatever is left is sold on March 5, 2027', quote: 'whatever is left on March 5, before the next report' },
    ],
  },

  // Accrued Interest
  'p-rss-bcno49': {
    targets: [{ kind: 'target', low: 35, by: '2028-12-31', quote: 'My 2028 price target is $35' }],
    claims: [
      {
        says: 'After 2027, profit and cash per share grow about 15% a year',
        quote: 'I expect adjusted EPS and free cash flow per share to compound at about 15% a year',
        by: '2029-03-01',
      },
    ],
  },
  'p-rss-4xjcwv': {
    claims: [
      {
        says: 'Operating income grows about 17% in the fourth quarter, to €820 million',
        quote: 'operating income should grow about 17% next quarter',
        by: '2027-02-28',
      },
    ],
  },

  // Compounding Quality
  'p-rss-ozqxyn': {
    claims: [
      {
        says: 'Revenue growth and the free cash flow margin add up to 40 or more',
        quote: 'Revenue growth plus free cash flow margin should be 40 or higher',
        test: { kind: 'figure', figure: 'growth_plus_cash_margin', op: '>=', value: 40 },
      },
    ],
  },

  // The Bear Cave
  'p-real-sym-bear-cave': {
    claims: [
      {
        says: 'The first term of the largest contract ends in July 2027',
        quote: 'The $7.5 billion contract’s first term ends in July 2027',
        by: '2027-07-31',
      },
    ],
  },
  'p-rss-gd9zty': {
    claims: [
      {
        says: 'About $300 million of credit runs out in June 2027',
        quote: 'About $300 million of Dream Finders’ credit line expires in June 2027',
        by: '2027-06-30',
      },
    ],
  },

  // Pound the Rock Investing
  'p-rss-2fffii': {
    targets: [
      { kind: 'target', low: 44, by: '2029-12-31', quote: 'the stock is worth around $44 per share' },
      { kind: 'downside', low: 12, high: 21, quote: 'is worth roughly $21 at today’s multiple and only falls back to $12-13' },
    ],
    claims: [
      {
        says: 'EBITDA after stock pay doubles to about $630 million by 2029',
        quote: 'EBITDA less SBC roughly doubles to about $630M by 2029',
        by: '2030-03-01',
      },
    ],
  },

  // Fuzzy Panda Research
  'p-rss-4zgvpo': {
    claims: [
      {
        says: 'Most of the profit depends on billing that could end',
        quote: '>80% of EBITDA could be at risk from excess carrier attachment billing',
      },
    ],
  },
  'p-rss-if3nma': {
    claims: [
      {
        says: 'The company has to restate its accounts in 2026',
        quote: 'could lead to a major negative financial restatement later this year',
        test: { kind: 'restatement' },
        by: '2026-12-31',
      },
    ],
  },
  'p-rss-71opa2': {
    claims: [
      {
        says: 'Revenue for 2025 misses the $150 million the company promised at least',
        quote: 'Eos has low to no chance of hitting their FY 2025 guidance',
        test: { kind: 'year_revenue', year: 2025, op: '<=', value: 150 },
        by: '2026-03-01',
      },
    ],
  },
  'p-rss-3e6qsw': {
    claims: [
      {
        says: 'Revenue for 2025 misses the $80 million the company promised at least',
        quote: 'We believe they have no shot of hitting guidance',
        test: { kind: 'year_revenue', year: 2025, op: '<=', value: 80 },
        by: '2026-03-31',
      },
    ],
  },

  // Market Sentiment
  'p-rss-hhfqod': {
    claims: [
      {
        says: 'The price only works if revenue reaches about $400 billion in 2030',
        quote: 'that’s roughly $400B of revenue in 2030',
        test: { kind: 'year_revenue', year: 2030, op: '>=', value: 400_000 },
        by: '2031-03-31',
      },
    ],
  },

  // Kairos Research
  'p-rss-4mc41k': {
    targets: [{ kind: 'target', upsidePct: [50, 180], quote: 'Potential upside: 50% - 180% depending on execution' }],
    claims: [
      {
        says: 'Revenue grows to $250 million a year, the company’s own goal',
        quote: '$250m is also managements revenue target',
        test: { kind: 'figure', figure: 'revenue_12m', op: '>=', value: 250 },
        by: '2029-12-31',
      },
    ],
  },

  // TSOH Investment Research
  'p-rss-qqenwi': {
    claims: [
      { says: 'Results in the second half of 2026 look bad', quote: 'The 2H 2026 results will be ugly', by: '2027-02-28' },
    ],
  },

  // Beating the Tide
  'p-rss-z23g3r': {
    targets: [
      { kind: 'target', low: 90, quote: 'I rate it a BUY with a $90 fair value' },
      { kind: 'best_case', low: 160, quote: 'Bear $28, base $90, bull $160' },
      { kind: 'downside', low: 28, quote: 'Bear $28, base $90, bull $160' },
    ],
    claims: [{ says: 'Lithium sells for $20,000 a ton', quote: 'My base case assumes $20,000/t' }],
  },

  // Hidden Gems Investing
  'p-rss-u7gxw7': {
    targets: [{ kind: 'target', upsidePct: [70, 100], by: '2029-10-28', quote: '70-100% upside over three years' }],
    claims: [
      {
        says: 'Revenue grows at least 7% a year, as the company aims for',
        quote: 'Management’s targets are to grow revenues at 7-10%',
        test: { kind: 'figure', figure: 'revenue_growth', op: '>=', value: 7 },
      },
      {
        says: 'Operating margin rises to at least 10%',
        quote: 'increase EBIT margins from 7.3% to 10-12%',
        test: { kind: 'figure', figure: 'operating_margin', op: '>=', value: 10 },
        by: '2029-10-28',
      },
    ],
  },
  'p-rss-1dpq71': {
    claims: [
      {
        says: 'The buildings earn money before overhead by the third quarter',
        quote: 'positive property-level EBITDA for the first time in either Q2 or Q3',
        by: '2026-11-30',
      },
    ],
  },
  'p-rss-krnibb': {
    targets: [{ kind: 'target', upsidePct: [100, 100], quote: 'We see well over 100% upside in our Base case' }],
  },

  // From 100K to 1M
  'p-rss-cg5z5a': {
    targets: [{ kind: 'target', low: 32.3, quote: 'Fair value is $32.30 and the expected IRR is about 13%' }],
    claims: [
      {
        says: 'Gross margin is at least 65%, as the company guides',
        quote: 'Gross margin guidance went up to at least 65%',
        test: { kind: 'figure', figure: 'gross_margin', op: '>=', value: 65 },
      },
    ],
  },

  // Yet Another Value Blog
  'p-real-tpb-yavb': {
    targets: [
      {
        kind: 'best_case',
        low: 1000,
        by: '2030-12-31',
        quote: 'George’s path to a $1,000 stock by 2030',
        whose: 'George Baxter',
      },
    ],
    claims: [
      {
        says: 'The old tobacco business alone is worth $35 to $45 a share',
        quote: 'from $35 to $45 a share for the legacy Zig-Zag and Stoker’s business',
      },
    ],
  },
  'p-rss-au3jc2': {
    targets: [
      { kind: 'target', low: 17, high: 19, quote: 'His sum of the parts gets to roughly $17 a share', whose: 'Zack Buckley' },
    ],
  },

  // Value Degen’s Substack
  'p-rss-c6hge9': {
    targets: [
      {
        kind: 'target',
        low: 90,
        high: 100,
        by: '2029-05-28',
        quote: 'Returning to a historical 1.5x price to sales would give a stock price of $90',
      },
    ],
    claims: [
      {
        says: 'Sales of more than $1.76 billion in 2026, as the company guides',
        quote: 'over $310 million of EBITDA on sales of more than $1.76 billion',
        test: { kind: 'year_revenue', year: 2026, op: '>=', value: 1760 },
        by: '2027-03-15',
      },
      {
        says: 'Debt falls to 2.5 years of EBITDA or less within two years',
        quote: 'for the next two years to bring that number back down to 2.5x or below',
        test: { kind: 'figure', figure: 'net_debt_ebitda', op: '<=', value: 2.5 },
        by: '2028-05-28',
      },
    ],
  },
  'p-rss-ey5azm': {
    targets: [{ kind: 'target', low: 20, by: '2028-12-31', quote: 'Over $20 by the end of 2028' }],
  },
  'p-rss-r3r6ot': {
    targets: [
      { kind: 'target', low: 32, by: '2027-12-31', quote: '$32 by the end of 2027 base case' },
      { kind: 'best_case', low: 80, by: '2027-12-31', quote: '$80 by the end of 2027 bull case' },
    ],
    claims: [
      {
        says: 'Revenue grows to $2.8 billion in 2027',
        quote: 'revenues will probably grow from $2.5 billion to $2.8 billion',
        test: { kind: 'year_revenue', year: 2027, op: '>=', value: 2800 },
        by: '2028-03-15',
      },
    ],
  },
  'p-rss-x553vs': {
    targets: [{ kind: 'target', low: 33.63, by: '2029-06-30', quote: '$33.63 by mid 2029' }],
  },

  // Wolf of Harcourt Street
  'p-rss-tq255s': {
    claims: [
      {
        says: 'Bookings of about $10 billion within a year and a half',
        quote: 'closer to $9.5 billion to $10.5 billion over the next 12 to 18 months',
        by: '2027-11-23',
      },
    ],
  },

  // Kontra Investments
  'p-rss-9z5n2u': {
    claims: [
      {
        says: 'The Danish shares trade near 370 kroner in September 2027',
        quote: 'Novo will trade at around DKK 370 in twelve months',
        by: '2027-09-16',
      },
    ],
  },

  // Deep Fundamental Research
  'p-rss-x6xfwl': {
    targets: [{ kind: 'target', low: 97, quote: 'I rate the stock as Short, with a target price of $97' }],
  },
  'p-rss-xz80uu': {
    targets: [{ kind: 'target', low: 153, quote: 'Target price: US$153' }],
  },

  // Value Punks
  'p-rss-omw1cq': {
    targets: [{ kind: 'target', upsidePct: [87, 87], by: '2027-03-21', quote: 'we see an 87% upside over the next ~3 years' }],
  },
  'p-rss-l3cn9c': {
    targets: [
      {
        kind: 'target',
        low: 64,
        by: '2026-12-31',
        quote: 'the per share equity value with the above assumptions is close to $64 per share',
      },
    ],
    claims: [
      {
        says: 'The margin gets close to 17% by 2026',
        quote: 'It is more likely than not that Fortrea’s margin approaches 17% by 2026',
        by: '2027-03-01',
      },
    ],
  },
};
