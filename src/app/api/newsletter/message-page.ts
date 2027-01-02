import { BRAND, EMAIL_COLORS as C, esc } from '@/lib/email/layout';

/** A small page for people arriving from an email. It needs no script and no account. */
export function messagePage(input: {
  title: string;
  body: string;
  /** Posts back to the same address, so a mail scanner that only opens links changes nothing. */
  confirmLabel?: string;
  link?: { label: string; href: string };
  status?: number;
}): Response {
  const link = input.link ?? { label: 'Go to StockPitches', href: '/' };
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(input.title)} | ${BRAND}</title>
<style>
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px 16px;background:${C.canvas};color:${C.ink};font:16px/1.6 -apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif}
main{width:100%;max-width:460px;padding:32px 28px;background:${C.card};border:1px solid ${C.line};border-radius:14px}
h1{margin:0 0 10px;font:400 31px/1.15 Georgia,'Times New Roman',serif}
p{margin:0 0 22px;color:${C.body}}
button,a.button{display:inline-block;padding:14px 22px;border:0;border-radius:6px;background:${C.emerald};color:#fff;font:600 15px/1 inherit;font-family:inherit;text-decoration:none;cursor:pointer}
a.quiet{display:inline-block;padding:12px 0;margin-left:18px;color:${C.body}}
:focus-visible{outline:3px solid ${C.emerald};outline-offset:3px}
</style>
</head>
<body><main>
<h1>${esc(input.title)}</h1>
<p>${esc(input.body)}</p>
${
  input.confirmLabel
    ? `<form method="post"><button type="submit">${esc(input.confirmLabel)}</button><a class="quiet" href="${esc(link.href)}">${esc(link.label)}</a></form>`
    : `<a class="button" href="${esc(link.href)}">${esc(link.label)}</a>`
}
</main></body>
</html>`;
  return new Response(html, {
    status: input.status ?? 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'private, no-store',
      // The address holds a personal token.
      'Referrer-Policy': 'no-referrer',
    },
  });
}
