import Link from 'next/link'
import { Button } from '@/components/ui/button'

export default async function ConfirmationPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; lote?: string }>
}) {
  const { error, lote } = await searchParams
  const approval =
    typeof lote === 'string' && /^[\p{L}\p{N}_-]{1,200}$/u.test(lote)
      ? `/habilitacao-leilao?lote=${encodeURIComponent(lote)}`
      : '/habilitacao-leilao'
  return (
    <main className="container mx-auto max-w-lg space-y-5 py-20 text-center">
      <h1 className="text-3xl font-medium">
        {error ? 'Link inválido ou expirado' : 'E-mail confirmado'}
      </h1>
      <p>
        {error
          ? 'Entre em Minha conta para solicitar um novo link de confirmação.'
          : 'Obrigado por confirmar seu e-mail na Fazenda Lermen.'}
      </p>
      <Button asChild>
        <Link href="/minha-conta">Minha conta</Link>
      </Button>
      {!error && (
        <div>
          <Link className="underline" href={approval}>
            Continuar habilitação para leilões
          </Link>
        </div>
      )}
    </main>
  )
}
