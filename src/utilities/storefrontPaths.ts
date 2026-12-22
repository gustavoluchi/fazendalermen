export const legacyPaths: Record<string, string> = {
  '/checkout/confirm-order': '/finalizar-compra/confirmar-pedido',
  '/shop': '/loja',
  '/products': '/produtos',
  '/account': '/minha-conta',
  '/orders': '/pedidos',
  '/checkout': '/finalizar-compra',
  '/login': '/entrar',
  '/logout': '/sair',
  '/consent': '/consentimento',
  '/create-account': '/criar-conta',
  '/forgot-password': '/esqueci-minha-senha',
  '/reset-password': '/redefinir-senha',
  '/find-order': '/buscar-pedido',
  '/home': '/',
  '/fazenda': '/a-fazenda',
}

export function storefrontPath(url: string) {
  const path = url.split(/[?#]/, 1)[0]
  if (legacyPaths[path]) return legacyPaths[path] + url.slice(path.length)
  return url.replace(/^\/(products|orders)(?=\/)/, (prefix) => legacyPaths[prefix])
}
