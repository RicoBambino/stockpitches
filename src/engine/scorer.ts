import type { Author, Company, Pitch, Verdict } from '@/lib/types';

function clamp(val: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, val));
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

/**
 * Computes transparent 4-pillar StockPitches Conviction Score (0-100):
 *  - 30% Pitch Momentum & Consensus (independent pitch count, recency, long vs short alignment)
 *  - 25% Author Track-Record Alpha (historical alpha & hit-rate of participating authors)
 *  - 25% Fundamental Quality (ROIC, operating margin, YoY revenue growth, FCF, balance sheet)
 *  - 20% Valuation & Asymmetry (EV/EBITDA, P/E, FCF yield, upside to target price)
 */
export function computeCompanyScores(
  company: Company,
  companyPitches: Pitch[],
  authorById: Map<string, Author>
): Company {
  const longPitches = companyPitches.filter((p) => p.stance === 'long');
  const shortPitches = companyPitches.filter((p) => p.stance === 'short');
  const totalPitches = companyPitches.length;

  // 1. Pitch Momentum & Consensus (0-100)
  let consensusScore = 50;
  if (totalPitches > 0) {
    const uniqueAuthors = new Set(companyPitches.map((p) => p.authorId)).size;
    const netBullRatio = (longPitches.length - shortPitches.length) / totalPitches; // -1 to +1
    const mostRecentMs = Math.max(
      ...companyPitches.map((p) => new Date(p.publishedAt).getTime())
    );
    const daysSinceLatest = Math.max(0, (Date.now() - mostRecentMs) / 86_400_000);
    const recencyBonus = Math.max(0, 18 - daysSinceLatest * 0.25);
    const coverageBonus = Math.min(26, uniqueAuthors * 6.5 + totalPitches * 2.5);
    consensusScore = clamp(50 + netBullRatio * 24 + coverageBonus + recencyBonus - 16);
  }

  // 2. Author Track-Record Alpha (0-100)
  let authorAlphaScore = 65;
  if (totalPitches > 0) {
    let weightedSum = 0;
    let weightTotal = 0;
    for (const pitch of companyPitches) {
      const author = authorById.get(pitch.authorId);
      const hitRate = author?.hitRatePct ?? 70;
      const avgAlpha = author?.avgAlphaPct ?? 12;
      const baseAuthorStrength = clamp(45 + (hitRate - 50) * 1.1 + avgAlpha * 1.15);
      // Short pitches reduce bullish author alignment score
      const directionalStrength =
        pitch.stance === 'short' ? 100 - baseAuthorStrength * 0.65 : baseAuthorStrength;
      const weight = pitch.isAiGenerated ? 0.65 : 1.0;
      weightedSum += directionalStrength * weight;
      weightTotal += weight;
    }
    authorAlphaScore = clamp(weightTotal > 0 ? weightedSum / weightTotal : 65);
  }

  // 3. Fundamental Quality (0-100)
  const roicPts =
    company.roicPct !== null ? clamp((company.roicPct / 35) * 32, 0, 32) : 14;
  const marginPts =
    company.operatingMarginPct !== null
      ? clamp((company.operatingMarginPct / 35) * 24, 0, 24)
      : 10;
  const growthPts =
    company.revenueGrowthYoyPct !== null
      ? clamp((company.revenueGrowthYoyPct / 28) * 24, 0, 24)
      : 10;
  const leveragePts =
    company.netDebtEbitda !== null
      ? company.netDebtEbitda <= 0
        ? 20
        : company.netDebtEbitda <= 1.5
          ? 16
          : company.netDebtEbitda <= 2.5
            ? 11
            : 4
      : 12;
  const qualityScore = clamp(roicPts + marginPts + growthPts + leveragePts);

  // 4. Valuation & Asymmetry (0-100)
  const evPts =
    company.evEbitda !== null
      ? company.evEbitda <= 12
        ? 36
        : company.evEbitda <= 18
          ? 28
          : company.evEbitda <= 26
            ? 20
            : company.evEbitda <= 40
              ? 12
              : 5
      : 15;
  const fcfPts =
    company.fcfYieldPct !== null
      ? clamp((company.fcfYieldPct / 6.5) * 32, 0, 32)
      : 12;
  const upsidePts =
    company.upsideTargetPct !== null
      ? clamp(((company.upsideTargetPct + 10) / 55) * 32, 0, 32)
      : 16;
  const valuationScore = clamp(evPts + fcfPts + upsidePts);

  // Composite weighted Conviction Score
  const convictionScore = round1(
    consensusScore * 0.3 +
      authorAlphaScore * 0.25 +
      qualityScore * 0.25 +
      valuationScore * 0.2
  );

  // Determine transparent verdict
  let verdict: Verdict = 'Watchlist';
  if (shortPitches.length > longPitches.length && convictionScore < 62) {
    verdict = shortPitches.length >= 2 && convictionScore < 52 ? 'Short Signal' : 'Contrarian Debate';
  } else if (shortPitches.length > 0 && longPitches.length > 0 && convictionScore < 74) {
    verdict = 'Contrarian Debate';
  } else if (convictionScore >= 80) {
    verdict = 'Strong Conviction';
  } else if (convictionScore >= 72) {
    verdict = 'High Conviction';
  } else {
    verdict = 'Watchlist';
  }

  const avgAlphaPct =
    totalPitches > 0
      ? round1(
          companyPitches.reduce((acc, p) => acc + p.alphaPct, 0) / totalPitches
        )
      : company.avgAlphaPct;

  const latestPitchAt =
    totalPitches > 0
      ? companyPitches
          .map((p) => p.publishedAt)
          .sort((a, b) => new Date(b).getTime() - new Date(a).getTime())[0]
      : company.latestPitchAt;

  return {
    ...company,
    convictionScore,
    consensusScore: Math.round(consensusScore),
    authorAlphaScore: Math.round(authorAlphaScore),
    qualityScore: Math.round(qualityScore),
    valuationScore: Math.round(valuationScore),
    verdict,
    pitchCount: totalPitches,
    longCount: longPitches.length,
    shortCount: shortPitches.length,
    avgAlphaPct,
    latestPitchAt,
  };
}

export function recomputeAllMetrics(
  companies: Company[],
  authors: Author[],
  pitches: Pitch[]
): { companies: Company[]; authors: Author[]; pitches: Pitch[] } {
  const companyMap = new Map(companies.map((c) => [c.id, c]));

  // Refresh return-since-pitch and alpha on every pitch based on current company price
  const updatedPitches = pitches.map((pitch) => {
    const co = companyMap.get(pitch.companyId);
    if (!co || !pitch.priceAtPitch || pitch.priceAtPitch <= 0) return pitch;

    const rawReturnPct = ((co.currentPrice - pitch.priceAtPitch) / pitch.priceAtPitch) * 100;
    const directionalReturnPct =
      pitch.stance === 'short' ? -rawReturnPct : rawReturnPct;
    const alphaPct = directionalReturnPct - pitch.sp500ReturnPct;

    return {
      ...pitch,
      returnSincePitchPct: round1(directionalReturnPct),
      alphaPct: round1(alphaPct),
    };
  });

  // Recompute author track record leaderboards from live pitches
  const pitchesByAuthor = new Map<string, Pitch[]>();
  for (const p of updatedPitches) {
    const arr = pitchesByAuthor.get(p.authorId) ?? [];
    arr.push(p);
    pitchesByAuthor.set(p.authorId, arr);
  }

  const updatedAuthors = authors.map((author) => {
    const list = pitchesByAuthor.get(author.id) ?? [];
    if (list.length === 0) return author;

    const hits = list.filter((p) => p.alphaPct > 0).length;
    const computedHitRate = (hits / list.length) * 100;
    const computedAvgReturn =
      list.reduce((sum, p) => sum + p.returnSincePitchPct, 0) / list.length;
    const computedAvgAlpha =
      list.reduce((sum, p) => sum + p.alphaPct, 0) / list.length;

    // Blend with verified multi-year baseline for authors with < 5 tracked pitches in store
    const blendWeight = Math.min(1, list.length / 5);
    const hitRatePct = round1(
      author.hitRatePct * (1 - blendWeight) + computedHitRate * blendWeight
    );
    const avgReturnPct = round1(
      author.avgReturnPct * (1 - blendWeight) + computedAvgReturn * blendWeight
    );
    const avgAlphaPct = round1(
      author.avgAlphaPct * (1 - blendWeight) + computedAvgAlpha * blendWeight
    );

    const best = [...list].sort(
      (a, b) => b.returnSincePitchPct - a.returnSincePitchPct
    )[0];

    return {
      ...author,
      pitchCount: list.length,
      hitRatePct,
      avgReturnPct,
      avgAlphaPct,
      bestCallTicker: best?.companyTicker || author.bestCallTicker,
      bestCallReturnPct: Math.max(
        author.bestCallReturnPct,
        best?.returnSincePitchPct ?? 0
      ),
    };
  });

  const authorMap = new Map(updatedAuthors.map((a) => [a.id, a]));
  const pitchesByCompany = new Map<string, Pitch[]>();
  for (const p of updatedPitches) {
    const arr = pitchesByCompany.get(p.companyId) ?? [];
    arr.push(p);
    pitchesByCompany.set(p.companyId, arr);
  }

  const updatedCompanies = companies
    .map((company) =>
      computeCompanyScores(
        company,
        pitchesByCompany.get(company.id) ?? [],
        authorMap
      )
    )
    .sort((a, b) => b.convictionScore - a.convictionScore);

  return {
    companies: updatedCompanies,
    authors: updatedAuthors.sort((a, b) => b.avgAlphaPct - a.avgAlphaPct),
    pitches: updatedPitches.sort(
      (a, b) =>
        new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
    ),
  };
}
