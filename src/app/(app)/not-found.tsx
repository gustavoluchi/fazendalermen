import Link from 'next/link'

import { Button } from '@/components/ui/button'

export default function NotFound() {
  return (
    <div className="container py-28">
      <div className="prose max-w-none">
        <h1 style={{ marginBottom: 0 }}>404</h1>
        <p className="mb-4">Esta página não foi encontrada.</p>
      </div>
      <Button asChild variant="default">
        <Link href="/">Voltar para o início</Link>
      </Button>
    </div>
  )
}
