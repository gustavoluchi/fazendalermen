import config from '@payload-config'
import { headers } from 'next/headers'
import Link from 'next/link'
import { getPayload } from 'payload'
import { EmailVerification } from '@/components/forms/AccountForm/EmailVerification'
import { AuctionApprovalForm } from '@/components/forms/AuctionApprovalForm'
import { Button } from '@/components/ui/button'
import { auctionVerificationCallback } from '@/lib/auth/verificationEmail'
import { buyerApproval } from '@/lib/auctions/service'
import { whatsappUrl } from '@/lib/farmContact'

export const metadata = { title: 'Habilitação para leilões' }

const statuses = {
  pending: 'Sua solicitação está em análise.',
  approved: 'Sua conta está habilitada para dar lances.',
  declined: 'Sua solicitação foi recusada.',
  revoked: 'Sua habilitação foi revogada.',
}

export default async function ApprovalPage({
  searchParams,
}: {
  searchParams: Promise<{ lote?: string }>
}) {
  const { lote } = await searchParams
  const back =
    typeof lote === 'string' && /^[\p{L}\p{N}_-]{1,200}$/u.test(lote)
      ? `/produtos/${encodeURIComponent(lote)}`
      : '/loja'
  const current =
    back === '/loja'
      ? '/habilitacao-leilao'
      : `/habilitacao-leilao?lote=${encodeURIComponent(lote ?? '')}`
  const redirect = encodeURIComponent(current)
  const payload = await getPayload({ config })
  const { user } = await payload.auth({ headers: await headers() })
  const approval = user ? await buyerApproval(payload, user.id) : undefined
  return (
    <main className="container mx-auto max-w-xl space-y-5 py-12">
      <h1 className="text-3xl font-semibold">Habilitação para leilões</h1>
      <p>A Fazenda analisa a solicitação antes de habilitar sua conta para dar lances.</p>
      {!user ? (
        <div className="flex flex-wrap gap-3">
          <Button asChild>
            <Link href={`/entrar?redirect=${redirect}`}>Entrar</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href={`/criar-conta?redirect=${redirect}`}>Criar conta</Link>
          </Button>
        </div>
      ) : !user.emailVerified ? (
        <EmailVerification
          email={user.email}
          verified={false}
          callbackURL={auctionVerificationCallback(current)}
        />
      ) : approval ? (
        <div className="space-y-2">
          <p role="status">{statuses[approval.status]}</p>
          {(approval.status === 'declined' || approval.status === 'revoked') && (
            <a className="underline" href={whatsappUrl}>
              Falar com a Fazenda no WhatsApp
            </a>
          )}
        </div>
      ) : (
        <AuctionApprovalForm
          lotSlug={back === '/loja' ? undefined : lote}
          initialPhone={user.phone ?? ''}
        />
      )}
      <Link className="inline-block underline" href={back}>
        {back === '/loja' ? 'Ver a loja' : 'Voltar ao leilão'}
      </Link>
    </main>
  )
}
