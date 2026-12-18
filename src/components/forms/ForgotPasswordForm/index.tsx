'use client'

import { FormError } from '@/components/forms/FormError'
import { FormItem } from '@/components/forms/FormItem'
import { Message } from '@/components/Message'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/providers/Auth'
import React, { Fragment, useCallback, useId, useState } from 'react'
import { useForm } from 'react-hook-form'

type FormData = {
  email: string
}

export const ForgotPasswordForm: React.FC = () => {
  const fieldId = useId()
  const { forgotPassword } = useAuth()
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)

  const {
    formState: { errors, isSubmitting },
    handleSubmit,
    register,
  } = useForm<FormData>()

  const onSubmit = useCallback(
    async (data: FormData) => {
      try {
        await forgotPassword({ email: data.email })
        setSuccess(true)
        setError('')
      } catch {
        setError(
          'Ocorreu um problema ao enviar o e-mail de redefinição de senha. Por favor, tente novamente.',
        )
      }
    },
    [forgotPassword],
  )

  return (
    <Fragment>
      {!success && (
        <React.Fragment>
          <h1 className="mb-4 text-xl">Esqueci minha senha</h1>
          <div className="prose dark:prose-invert mb-8">
            <p>
              Informe seu e-mail abaixo. Você receberá uma mensagem com instruções para redefinir
              sua senha.
            </p>
          </div>
          <form className="max-w-lg" onSubmit={handleSubmit(onSubmit)}>
            <Message className="mb-8" error={error} />

            <FormItem className="mb-8">
              <Label htmlFor={`${fieldId}-email`} className="mb-2">
                Endereço de e-mail
              </Label>
              <Input
                id={`${fieldId}-email`}
                {...register('email', { required: 'Por favor, informe seu e-mail.' })}
                type="email"
              />
              {errors.email ? <FormError message={errors.email.message} /> : null}
            </FormItem>

            <Button disabled={isSubmitting} type="submit" variant="default">
              {isSubmitting ? 'Enviando...' : 'Recuperar senha'}
            </Button>
          </form>
        </React.Fragment>
      )}
      {success ? (
        <React.Fragment>
          <h1 className="mb-4 text-xl">Solicitação enviada</h1>
          <div className="prose dark:prose-invert">
            <p>
              Verifique seu e-mail para acessar o link que permitirá redefinir sua senha com
              segurança.
            </p>
          </div>
        </React.Fragment>
      ) : null}
    </Fragment>
  )
}
