export function auctionVerificationCallback(approvalPath: string) {
  if (!/^\/habilitacao-leilao(?:\?|$)/.test(approvalPath)) return undefined
  const path = new URL(approvalPath, 'https://localhost')
  const lot = path.searchParams.get('lote')
  return lot && /^[\p{L}\p{N}_-]{1,200}$/u.test(lot)
    ? `/confirmar-email?origem=leilao&lote=${encodeURIComponent(lot)}`
    : '/confirmar-email?origem=leilao'
}

function parseCallbackParams(baseURL: string, verificationURL?: string) {
  if (!verificationURL) return { isAuction: false, lot: null }
  try {
    const callback = new URL(verificationURL, baseURL).searchParams.get('callbackURL')
    if (!callback || !/^\/confirmar-email\?/.test(callback)) return { isAuction: false, lot: null }
    const parsed = new URL(callback, baseURL)
    const lot = parsed.searchParams.get('lote')
    const validLot = lot && /^[\p{L}\p{N}_-]{1,200}$/u.test(lot) ? lot : null
    const isAuction = parsed.searchParams.get('origem') === 'leilao' || Boolean(validLot)
    return { isAuction, lot: validLot }
  } catch {
    return { isAuction: false, lot: null }
  }
}

export function verificationEmail(baseURL: string, token: string, verificationURL?: string) {
  const link = new URL('/api/auth/verify-email', baseURL)
  link.searchParams.set('token', token)
  const { isAuction, lot } = parseCallbackParams(baseURL, verificationURL)
  const callbackURL = lot
    ? `/confirmar-email?origem=leilao&lote=${encodeURIComponent(lot)}`
    : isAuction
      ? '/confirmar-email?origem=leilao'
      : '/confirmar-email'
  link.searchParams.set('callbackURL', callbackURL)
  const href = link.href.replaceAll('&', '&amp;')
  const subject = 'Confirme seu e-mail — Fazenda Lermen'
  const intro =
    'Para confirmar que este e-mail é seu, use o botão abaixo. O link vale por uma hora.'
  const note = 'Se você não solicitou esta confirmação, pode ignorar esta mensagem.'
  return {
    subject,
    text: `Fazenda Lermen\n\nConfirme seu e-mail pelo link abaixo em até uma hora.\n${link.href}\n\n${note}`,
    html: `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#ebe6d7;color:#253827;font:16px/1.6 Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#faf8f0;border-radius:16px">
<tr><td align="center" style="padding:32px 24px 24px">
<img src="${link.origin}/simbolo-lermen.png" width="48" height="48" alt="" style="display:block">
<div style="font:bold 22px Georgia,serif;margin:8px 0 28px">Fazenda Lermen</div>
<div style="color:#895825;font:bold 11px Arial,sans-serif;letter-spacing:2px">MINHA CONTA</div>
<h1 style="font:32px/1.2 Georgia,serif;margin:10px 0 16px">Confirme seu e-mail</h1>
<p style="max-width:360px;margin:0 auto 24px">${intro}</p>
<a href="${href}" style="display:inline-block;background:#253827;color:#faf8f0;border-radius:28px;padding:14px 28px;font:bold 16px Arial,sans-serif;text-decoration:none">Confirmar meu e-mail</a>
<p style="font-size:14px;margin:26px 0 4px">Se o botão não funcionar, copie este link no navegador.</p>
<div style="text-align:left;font-size:12px;word-break:break-all;overflow-wrap:anywhere"><a href="${href}" style="color:#52694e">${href}</a></div>
</td></tr><tr><td align="center" style="border-top:1px solid #ddd7c7;padding:18px 24px;color:#5c6b5d;font-size:13px">${note}</td></tr>
</table></td></tr></table></body></html>`,
  }
}
