'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { getSafeRedirect } from 'payload/shared'
import type React from 'react'
import { useCallback, useId, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { FormError } from '@/components/forms/FormError'
import { FormItem } from '@/components/forms/FormItem'
import { Message } from '@/components/Message'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { auctionVerificationCallback } from '@/lib/auth/verificationEmail'
import { Label } from '@/components/ui/label'
import { trackSignUp } from '@/lib/analytics'
import { normalizeBuyerPhone, phoneError } from '@/lib/buyerPhone'
import { useAuth } from '@/providers/Auth'

type FormData = {
  name: string
  email: string
  phone?: string
  password: string
  passwordConfirm: string
}

export const CreateAccountForm: React.FC = () => {
  const fieldId = useId()
  const searchParams = useSearchParams()
  const allParams = searchParams.toString() ? `?${searchParams.toString()}` : ''
  const { create } = useAuth()
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<null | string>(null)

  const {
    formState: { errors },
    handleSubmit,
    register,
    watch,
  } = useForm<FormData>()

  const password = useRef({})
  password.current = watch('password', '')

  const onSubmit = useCallback(
    async (data: FormData) => {
      setError(null)
      const redirect = getSafeRedirect({
        fallbackTo: `/minha-conta?success=${encodeURIComponent('Conta criada com sucesso')}`,
        redirectTo: searchParams.get('redirect') ?? '',
      })

      setLoading(true)
      try {
        const phone = data.phone?.trim()
          ? (normalizeBuyerPhone(data.phone) ?? data.phone.trim())
          : undefined
        await create({ ...data, phone, callbackURL: auctionVerificationCallback(redirect) })
        trackSignUp('email')
        router.push(redirect)
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Ocorreu um erro ao criar sua conta. Tente novamente.',
        )
      } finally {
        setLoading(false)
      }
    },
    [create, router, searchParams],
  )

  return (
    <form className="max-w-lg py-4" onSubmit={handleSubmit(onSubmit)}>
      <div className="prose dark:prose-invert mb-6">
        <p>
          Crie sua conta na Fazenda Lermen para acompanhar seus pedidos e facilitar suas próximas
          compras.
        </p>
      </div>

      <Message error={error} />

      <div className="mb-8 flex flex-col gap-8">
        <FormItem>
          <Label htmlFor={`${fieldId}-name`} className="mb-2">
            Nome
          </Label>
          <Input
            id={`${fieldId}-name`}
            autoComplete="name"
            aria-required="true"
            {...register('name', {
              required: 'O nome é obrigatório.',
              setValueAs: (value: string) => value.trim(),
            })}
          />
          {errors.name ? <FormError message={errors.name.message} /> : null}
        </FormItem>

        <FormItem>
          <Label htmlFor={`${fieldId}-email`} className="mb-2">
            Endereço de e-mail
          </Label>
          <Input
            id={`${fieldId}-email`}
            {...register('email', { required: 'O e-mail é obrigatório.' })}
            type="email"
          />
          {errors.email ? <FormError message={errors.email.message} /> : null}
        </FormItem>

        <FormItem>
          <Label htmlFor={`${fieldId}-phone`} className="mb-2">
            WhatsApp com DDD (opcional)
          </Label>
          <Input
            id={`${fieldId}-phone`}
            type="tel"
            autoComplete="tel"
            placeholder="(51) 99999-1234"
            maxLength={25}
            {...register('phone', {
              validate: (value) =>
                !value?.trim() || Boolean(normalizeBuyerPhone(value)) || phoneError,
            })}
          />
          {errors.phone ? <FormError message={errors.phone.message} /> : null}
        </FormItem>

        <FormItem>
          <Label htmlFor={`${fieldId}-password`} className="mb-2">
            Nova senha
          </Label>
          <Input
            id={`${fieldId}-password`}
            {...register('password', {
              required: 'A senha é obrigatória.',
              minLength: { value: 8, message: 'A senha deve ter pelo menos 8 caracteres.' },
            })}
            type="password"
          />
          {errors.password ? <FormError message={errors.password.message} /> : null}
        </FormItem>

        <FormItem>
          <Label htmlFor={`${fieldId}-passwordConfirm`} className="mb-2">
            Confirmar senha
          </Label>
          <Input
            id={`${fieldId}-passwordConfirm`}
            {...register('passwordConfirm', {
              required: 'Por favor, confirme sua senha.',
              validate: (value) => value === password.current || 'As senhas não conferem',
            })}
            type="password"
          />
          {errors.passwordConfirm ? <FormError message={errors.passwordConfirm.message} /> : null}
        </FormItem>
      </div>
      <Button disabled={loading} type="submit" variant="default">
        {loading ? 'Processando...' : 'Criar conta'}
      </Button>

      <div className="prose dark:prose-invert mt-8">
        <p>
          {'Já tem uma conta? '}
          <Link href={`/entrar${allParams}`}>Entrar</Link>
        </p>
      </div>
    </form>
  )
}
