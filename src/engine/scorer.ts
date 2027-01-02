import type { Author, Company, Pitch, ThesisClaim, Verdict } from '@/lib/types';
import { computeThesisHealth } from '@/engine/thesis-evaluator';

function clamp(val: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, val));
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

/** Coverage takes no side, and without a verified entry the return fields are empty, not zero. */
const isMeasured = (p: Pitch) => p.stance !== 'watch' && p.entryTradeDate !== null;

export function computeCompanyScores(
  company: Company,
  publishedPitches: Pitch[],
  authorById: Map<string, Author>
): Company {
  const longPitches = publishedPitches.filter((p) => p.stance === 'long');
  const shortPitches = publishedPitches.filter((p) => p.stance === 'short');
  const totalPitches = publishedPitches.length;
  const measured = publishedPitches.filter(isMeasured);

  // 1. Pitch Consensus & Thesis Health (30%)
  let consensusScore = 50;
  if (totalPitches > 0) {
    const netBullRatio = (longPitches.length - shortPitches.length) / totalPitches;
    const intactCount = publishedPitches.filter(
      (p) => p.thesisHealth === 'intact' || p.thesisHealth === 'played_out'
    ).length;
    const brokenCount = publishedPitches.filter((p) => p.thesisHealth === 'broken').length;
    const healthBonus = ((intactCount - brokenCount) / totalPitches) * 20;
    consensusScore = clamp(55 + netBullRatio * 22 + healthBonus + Math.min(12, totalPitches * 4));
  }

  // 2. Author Track Record & Realized Pitch Alpha (25%)
  let authorAlphaScore = 55;
  if (measured.length > 0) {
    const avgPitchAlpha = measured.reduce((sum, p) => sum + p.alphaPct, 0) / measured.length;
    const avgAuthorHit =
      measured.reduce((sum, p) => sum + (authorById.get(p.authorId)?.hitRatePct ?? 50), 0) /
      measured.length;
    authorAlphaScore = clamp(50 + avgPitchAlpha * 1.4 + (avgAuthorHit - 50) * 0.4);
  }

  // 3. SEC XBRL Fundamental Quality (25%)
  const marginPts =
    company.operatingMarginPct !== null
      ? clamp(((company.operatingMarginPct + 5) / 30) * 45, 0, 45)
      : 22;
  const growthPts =
    company.revenueGrowthYoyPct !== null
      ? clamp(((company.revenueGrowthYoyPct + 5) / 25) * 35, 0, 35)
      : 18;
  const leveragePts =
    company.netDebtEbitda !== null
      ? company.netDebtEbitda <= 1.5
        ? 20
        : company.netDebtEbitda <= 3.0
          ? 12
          : 5
      : 14;
  const qualityScore = clamp(marginPts + growthPts + leveragePts);

  // 4. Valuation & Risk Asymmetry (20%)
  const evPts =
    company.evEbitda !== null
      ? company.evEbitda <= 10
        ? 55
        : company.evEbitda <= 15
          ? 42
          : company.evEbitda <= 22
            ? 28
            : 15
      : 30;
  const themeBonus = company.themes.includes('deep-value')
    ? 28
    : company.themes.includes('special-situations')
      ? 24
      : company.themes.includes('short-ideas')
        ? 8
        : 20;
  const valuationScore = clamp(evPts + themeBonus);

  const convictionScore = round1(
    consensusScore * 0.3 +
      authorAlphaScore * 0.25 +
      qualityScore * 0.25 +
      valuationScore * 0.2
  );

  let verdict: Verdict = 'Watchlist';
  if (shortPitches.length > longPitches.length) {
    verdict = 'Short Signal';
  } else if (shortPitches.length > 0 && longPitches.length > 0) {
    verdict = 'Contrarian Debate';
  } else if (convictionScore >= 76) {
    verdict = 'Strong Conviction';
  } else if (convictionScore >= 65) {
    verdict = 'High Conviction';
  } else {
    verdict = 'Watchlist';
  }

  const avgAlphaPct =
    measured.length > 0
      ? round1(measured.reduce((acc, p) => acc + p.alphaPct, 0) / measured.length)
      : 0;

  const latestPitchAt =
    totalPitches > 0
      ? publishedPitches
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

/**
 * Recomputes 100% honest author statistics (ZERO fabricated baselines!) and
 * company scores strictly from published pitches and real Living Thesis claim states.
 * The site replaces these at load time (see `enrichStore` and signal-score.ts); they only feed the
 * raw snapshot and its copy in Supabase.
 */
export function recomputeAllMetrics(
  companies: Company[],
  authors: Author[],
  pitches: Pitch[],
  claims: ThesisClaim[]
): { companies: Company[]; authors: Author[]; pitches: Pitch[] } {
  const claimsByPitch = new Map<string, ThesisClaim[]>();
  for (const c of claims) {
    const arr = claimsByPitch.get(c.pitchId) ?? [];
    arr.push(c);
    claimsByPitch.set(c.pitchId, arr);
  }

  const updatedPitches = pitches.map((p) => {
    const pitchClaims = claimsByPitch.get(p.id) ?? [];
    return {
      ...p,
      thesisHealth: computeThesisHealth(pitchClaims),
    };
  });

  const publishedPitches = updatedPitches.filter((p) => p.status === 'published');
  const pitchesByAuthor = new Map<string, Pitch[]>();
  for (const p of publishedPitches) {
    const arr = pitchesByAuthor.get(p.authorId) ?? [];
    arr.push(p);
    pitchesByAuthor.set(p.authorId, arr);
  }

  // Strictly honest author metrics computed ONLY from published calls with a verified entry
  const updatedAuthors = authors.map((author) => {
    const list = (pitchesByAuthor.get(author.id) ?? []).filter(isMeasured);
    if (list.length === 0) {
      return {
        ...author,
        pitchCount: 0,
        hitRatePct: 0,
        avgReturnPct: 0,
        avgAlphaPct: 0,
        bestCallTicker: '',
        bestCallReturnPct: 0,
      };
    }

    const hits = list.filter((p) => p.alphaPct > 0).length;
    const hitRatePct = round1((hits / list.length) * 100);
    const avgReturnPct = round1(
      list.reduce((sum, p) => sum + p.returnSincePitchPct, 0) / list.length
    );
    const avgAlphaPct = round1(
      list.reduce((sum, p) => sum + p.alphaPct, 0) / list.length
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
      bestCallTicker: best?.companyTicker ?? '',
      bestCallReturnPct: best?.returnSincePitchPct ?? 0,
    };
  });

  const authorMap = new Map(updatedAuthors.map((a) => [a.id, a]));
  const pitchesByCompany = new Map<string, Pitch[]>();
  for (const p of publishedPitches) {
    const arr = pitchesByCompany.get(p.companyId) ?? [];
    arr.push(p);
    pitchesByCompany.set(p.companyId, arr);
  }

  const updatedCompanies = companies
    .map((co) =>
      computeCompanyScores(co, pitchesByCompany.get(co.id) ?? [], authorMap)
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
