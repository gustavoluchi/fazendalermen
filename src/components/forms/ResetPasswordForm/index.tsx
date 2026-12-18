'use client'

import { FormError } from '@/components/forms/FormError'
import { FormItem } from '@/components/forms/FormItem'
import { Message } from '@/components/Message'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/providers/Auth'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import type React from 'react'
import { useCallback, useId, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'

type FormData = {
  password: string
  passwordConfirm: string
}

export const ResetPasswordForm: React.FC = () => {
  const fieldId = useId()
  const searchParams = useSearchParams()
  const token = searchParams.get('token') || ''
  const { resetPassword } = useAuth()
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)

  const {
    formState: { errors, isSubmitting },
    handleSubmit,
    register,
    watch,
  } = useForm<FormData>()

  const password = useRef('')
  password.current = watch('password', '')

  const onSubmit = useCallback(
    async (data: FormData) => {
      setError(null)
      if (!token) {
        setError('Link de redefinição inválido ou expirado.')
        return
      }
      try {
        await resetPassword({
          password: data.password,
          passwordConfirm: data.passwordConfirm,
          token,
        })
        setSuccess(true)
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Não foi possível redefinir sua senha. Solicite um novo link.',
        )
      }
    },
    [resetPassword, token],
  )

  if (success) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-medium">Senha redefinida</h1>
        <p className="text-muted-foreground text-sm">
          Sua senha foi atualizada com sucesso. Agora você já pode entrar na sua conta.
        </p>
        <Button asChild>
          <Link href="/entrar">Ir para o login</Link>
        </Button>
      </div>
    )
  }

  return (
    <form className="max-w-lg space-y-6" onSubmit={handleSubmit(onSubmit)}>
      <h1 className="text-xl font-medium">Definir nova senha</h1>
      <Message error={error} />

      <FormItem>
        <Label htmlFor={`${fieldId}-password`}>Nova senha</Label>
        <Input
          id={`${fieldId}-password`}
          type="password"
          {...register('password', {
            required: 'Informe uma nova senha.',
            minLength: { value: 8, message: 'A senha deve ter pelo menos 8 caracteres.' },
          })}
        />
        {errors.password ? <FormError message={errors.password.message} /> : null}
      </FormItem>

      <FormItem>
        <Label htmlFor={`${fieldId}-passwordConfirm`}>Confirmar nova senha</Label>
        <Input
          id={`${fieldId}-passwordConfirm`}
          type="password"
          {...register('passwordConfirm', {
            required: 'Confirme sua nova senha.',
            validate: (value) => value === password.current || 'As senhas não conferem.',
          })}
        />
        {errors.passwordConfirm ? <FormError message={errors.passwordConfirm.message} /> : null}
      </FormItem>

      <Button disabled={isSubmitting} type="submit">
        {isSubmitting ? 'Salvando...' : 'Redefinir senha'}
      </Button>
    </form>
  )
}
