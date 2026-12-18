'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { getSafeRedirect } from 'payload/shared'
import React, { useCallback, useId } from 'react'
import { useForm } from 'react-hook-form'
import { FormError } from '@/components/forms/FormError'
import { FormItem } from '@/components/forms/FormItem'
import { Message } from '@/components/Message'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { trackLogin } from '@/lib/analytics'
import { useAuth } from '@/providers/Auth'

type FormData = {
  email: string
  password: string
}

export const LoginForm: React.FC = () => {
  const fieldId = useId()
  const searchParams = useSearchParams()
  const allParams = searchParams.toString() ? `?${searchParams.toString()}` : ''
  const redirectTo = getSafeRedirect({
    fallbackTo: '/minha-conta',
    redirectTo: searchParams.get('redirect') ?? '',
  })
  const { login, loginWithPasskey } = useAuth()
  const router = useRouter()
  const [error, setError] = React.useState<null | string>(null)
  const [passkeyLoading, setPasskeyLoading] = React.useState(false)

  const {
    formState: { errors, isLoading, isSubmitting },
    handleSubmit,
    register,
  } = useForm<FormData>()

  const onSubmit = useCallback(
    async (data: FormData) => {
      setError(null)
      try {
        await login(data)
        trackLogin('email')
        router.push(redirectTo)
      } catch (_) {
        setError('E-mail ou senha inválidos. Por favor, tente novamente.')
      }
    },
    [login, redirectTo, router],
  )

  const onPasskeyLogin = useCallback(async () => {
    setError(null)
    setPasskeyLoading(true)
    try {
      await loginWithPasskey()
      trackLogin('passkey')
      router.push(redirectTo)
    } catch (_) {
      setError(
        'Não foi possível entrar com chave de acesso. Tente novamente ou use e-mail e senha.',
      )
    } finally {
      setPasskeyLoading(false)
    }
  }, [loginWithPasskey, redirectTo, router])

  return (
    <form className="" onSubmit={handleSubmit(onSubmit)}>
      <Message className="classes.message" error={error} />
      <div className="flex flex-col gap-8">
        <FormItem>
          <Label htmlFor={`${fieldId}-email`}>E-mail</Label>
          <Input
            id={`${fieldId}-email`}
            type="email"
            {...register('email', { required: 'O e-mail é obrigatório.' })}
          />
          {errors.email ? <FormError message={errors.email.message} /> : null}
        </FormItem>

        <FormItem>
          <Label htmlFor={`${fieldId}-password`}>Senha</Label>
          <Input
            id={`${fieldId}-password`}
            type="password"
            {...register('password', { required: 'Por favor, informe sua senha.' })}
          />
          {errors.password ? <FormError message={errors.password.message} /> : null}
        </FormItem>

        <div className="text-primary/70 prose prose-a:hover:text-primary dark:prose-invert mb-6">
          <p>
            Esqueceu sua senha?{' '}
            <Link href={`/esqueci-minha-senha${allParams}`}>Clique aqui para redefinir</Link>
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-4">
        <div className="flex justify-between gap-4">
          <Button asChild variant="outline" size="lg">
            <Link href={`/criar-conta${allParams}`} className="max-w-[50%] grow">
              Criar uma conta
            </Link>
          </Button>
          <Button
            className="grow"
            disabled={isLoading || isSubmitting || passkeyLoading}
            size="lg"
            type="submit"
            variant="default"
          >
            {isLoading || isSubmitting ? 'Processando...' : 'Continuar'}
          </Button>
        </div>

        <Button
          disabled={isLoading || isSubmitting || passkeyLoading}
          onClick={onPasskeyLogin}
          size="lg"
          type="button"
          variant="secondary"
        >
          {passkeyLoading ? 'Verificando chave de acesso...' : 'Entrar com chave de acesso'}
        </Button>
      </div>
    </form>
  )
}
