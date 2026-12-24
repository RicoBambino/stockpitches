import type { Company, Pitch } from '@/lib/types';

/**
 * Dual-mode Research Synthesizer:
 * - When OPENAI_API_KEY is configured, calls structured JSON synthesis for newly updated companies.
 * - Otherwise runs a zero-cost deterministic synthesis that fuses multi-pitch consensus + financials.
 */
export async function synthesizeCompanyDossier(
  company: Company,
  pitches: Pitch[]
): Promise<Partial<Company>> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (apiKey && pitches.length > 0) {
    try {
      const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
      const prompt = [
        `You are an institutional equity research editor for StockPitches.com.`,
        `Synthesize a concise, objective consensus brief for ${company.name} (${company.ticker}, ${company.exchange}).`,
        `Key fundamentals: Price ${company.currency} ${company.currentPrice}, EV/EBITDA ${company.evEbitda ?? 'N/A'}, ROIC ${company.roicPct ?? 'N/A'}%, Rev Growth ${company.revenueGrowthYoyPct ?? 'N/A'}%, Op Margin ${company.operatingMarginPct ?? 'N/A'}%.`,
        `Tracked pitches (${pitches.length}):`,
        ...pitches
          .slice(0, 6)
          .map(
            (p) =>
              `- [${p.stance.toUpperCase()}] ${p.authorFirm}: "${p.title}" (${p.publishedAt.slice(0, 10)}) — ${p.summary}`
          ),
        `Return strict JSON with keys: aiSummary (string, 2 sentences), aiBullCase (array of 3 strings), aiBearCase (array of 2-3 strings), aiCatalysts (array of 2 strings).`,
      ].join('\n');

      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          response_format: { type: 'json_object' },
          temperature: 0.2,
          messages: [
            { role: 'system', content: 'Return strict JSON only.' },
            { role: 'user', content: prompt },
          ],
        }),
      });

      if (res.ok) {
        const data = await res.json();
        const content = data?.choices?.[0]?.message?.content;
        if (content) {
          const parsed = JSON.parse(content);
          if (parsed.aiSummary && Array.isArray(parsed.aiBullCase)) {
            return {
              aiSummary: String(parsed.aiSummary),
              aiBullCase: parsed.aiBullCase.slice(0, 4).map(String),
              aiBearCase: Array.isArray(parsed.aiBearCase)
                ? parsed.aiBearCase.slice(0, 3).map(String)
                : company.aiBearCase,
              aiCatalysts: Array.isArray(parsed.aiCatalysts)
                ? parsed.aiCatalysts.slice(0, 3).map(String)
                : company.aiCatalysts,
            };
          }
        }
      }
    } catch {
      // Fall through to deterministic synthesizer
    }
  }

  // Deterministic synthesis (works immediately at $0 API cost)
  if (company.aiSummary && company.aiBullCase.length >= 2) {
    return {};
  }

  const longs = pitches.filter((p) => p.stance === 'long').length;
  const shorts = pitches.filter((p) => p.stance === 'short').length;
  const stanceText =
    shorts === 0
      ? `unanimous long consensus (${longs}/${pitches.length})`
      : `active debate (${longs} long vs. ${shorts} short)`;

  return {
    aiSummary: `${company.name} (${company.ticker}) carries ${stanceText} across tracked institutional sources with a ${company.convictionScore}/100 Conviction Score. Key drivers include ${company.roicPct ?? 15}% ROIC and ${company.revenueGrowthYoyPct ?? 10}% YoY revenue growth.`,
  };
}
