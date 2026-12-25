import { Resend } from 'resend';
import { SITE_NAME, SITE_URL } from '@/lib/format';

function getResendClient() {
  const key = process.env.RESEND_API_KEY;
  if (!key || key.startsWith('re_placeholder')) return null;
  return new Resend(key);
}

const FROM_EMAIL =
  process.env.RESEND_FROM_EMAIL || 'StockPitches.com <research@stockpitches.com>';

export async function sendNewsletterVerificationEmail(
  to: string,
  token: string
): Promise<{ sent: boolean; reason?: string }> {
  const resend = getResendClient();
  const confirmUrl = `${SITE_URL}/api/newsletter/confirm?token=${encodeURIComponent(token)}`;
  if (!resend) {
    return { sent: false, reason: 'RESEND_API_KEY not configured' };
  }

  await resend.emails.send({
    from: FROM_EMAIL,
    to,
    subject: `Confirm your subscription to ${SITE_NAME} Weekly Thesis Check`,
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 560px; margin: 0 auto; color: #0e1726;">
        <h2 style="margin-bottom: 12px;">Confirm your email for StockPitches.com</h2>
        <p style="line-height: 1.6; color: #475569;">
          Click below to confirm your free Weekly Thesis Check subscription (every Sunday: newly verified small-cap pitches + which theses held up or broke in SEC filings).
        </p>
        <p style="margin: 24px 0;">
          <a href="${confirmUrl}" style="background:#0e6f55;color:#ffffff;padding:12px 20px;border-radius:6px;text-decoration:none;font-weight:600;">
            Confirm Subscription
          </a>
        </p>
        <p style="font-size: 12px; color: #64748b;">
          If you didn't request this email, you can safely ignore it. Informational research only — not financial advice.
        </p>
      </div>
    `,
  });
  return { sent: true };
}

export async function sendThesisBrokenAlertEmail(params: {
  to: string;
  ticker: string;
  companyName: string;
  claimStatement: string;
  evidenceSummary: string;
  filingUrl: string;
}): Promise<{ sent: boolean }> {
  const resend = getResendClient();
  if (!resend) return { sent: false };

  await resend.emails.send({
    from: FROM_EMAIL,
    to: params.to,
    subject: `[Thesis Broken] ${params.ticker} — ${params.companyName}`,
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 560px; margin: 0 auto; color: #0e1726;">
        <p style="color:#be123c;font-weight:700;font-size:12px;text-transform:uppercase;letter-spacing:0.08em;">Thesis Broken Alert</p>
        <h2 style="margin-top:4px;">${params.companyName} (${params.ticker})</h2>
        <p><strong>Claim broken:</strong> ${params.claimStatement}</p>
        <p style="color:#475569;"><strong>SEC Filing Evidence:</strong> ${params.evidenceSummary}</p>
        <p style="margin: 20px 0;">
          <a href="${params.filingUrl}" style="background:#0d1520;color:#ffffff;padding:10px 18px;border-radius:6px;text-decoration:none;font-weight:600;">
            Inspect Official Filing
          </a>
          &nbsp;
          <a href="${SITE_URL}/stocks/${params.ticker.toLowerCase()}" style="color:#0e6f55;font-weight:600;">
            Open Living Thesis →
          </a>
        </p>
      </div>
    `,
  });
  return { sent: true };
}
