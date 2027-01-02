import { BRAND, button, frame, paragraph, textFrame, type RenderedEmail } from '@/lib/email/layout';
import { SITE_URL } from '@/lib/format';

export function renderConfirmation(input: { confirmUrl: string; postalAddress?: string | null }): RenderedEmail {
  const subject = 'Please confirm your email address';
  const heading = 'One click and you are in';
  const lines = [
    `You asked for the free weekly brief from ${BRAND}. Please confirm that this address is yours.`,
    'Every Sunday you get the new pitches, short reports and insider purchases of the week, plus the ideas that stopped passing their checks.',
    'The link works for 7 days.',
  ];
  const footer = {
    reason: 'If you did not ask for this, ignore this email. You will not hear from us again.',
    postalAddress: input.postalAddress,
  };
  return {
    subject,
    html: frame({
      subject,
      preheader: 'Confirm your address to get the weekly brief.',
      heading,
      body: `${paragraph(lines[0])}${paragraph(lines[1])}${button('Confirm my address', input.confirmUrl)}${`<div style="height:14px"></div>`}${paragraph(lines[2])}`,
      footer,
    }),
    text: textFrame(heading, [...lines.slice(0, 2), `Confirm: ${input.confirmUrl}`, lines[2]], footer),
  };
}

/** Sent about three days before a trial ends. The wording depends on whether anything will be charged. */
export function renderTrialEnding(input: {
  endsOn: string;
  hasCard: boolean;
  price: string;
  postalAddress?: string | null;
}): RenderedEmail {
  const { endsOn, hasCard, price } = input;
  const subject = hasCard ? `Your trial ends on ${endsOn}, then ${price}` : `Your trial ends on ${endsOn}`;
  const heading = `Your trial ends on ${endsOn}`;
  const lines = hasCard
    ? [
        `After that your card is charged ${price}, until you cancel.`,
        'If Pro is not for you, cancel before that day from your account page and you pay nothing.',
      ]
    : [
        'There is no card on file, so nothing will be charged. Pro simply stops that day, and everything you saved stays in your account.',
        `If you want to keep Pro at ${price}, add a card on your account page.`,
      ];
  const url = `${SITE_URL}/account`;
  const footer = {
    reason: 'You get this because you started a free trial of StockPitches Pro.',
    postalAddress: input.postalAddress,
  };
  return {
    subject,
    html: frame({
      subject,
      preheader: lines[0],
      heading,
      body: `${lines.map(paragraph).join('')}${button('Open my account', url)}`,
      footer,
    }),
    text: textFrame(heading, [...lines, url], footer),
  };
}
