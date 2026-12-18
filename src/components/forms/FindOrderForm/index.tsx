'use client'

import { FormError } from '@/components/forms/FormError'
import { FormItem } from '@/components/forms/FormItem'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { trackFindOrder } from '@/lib/analytics'
import { useAuth } from '@/providers/Auth'
import type React from 'react'
import { Fragment, useCallback, useId, useState } from 'react'
import { useForm } from 'react-hook-form'
import { sendOrderAccessEmail } from './sendOrderAccessEmail'

type FormData = {
  email: string
  orderID: string
}

type Props = {
  initialEmail?: string
}

export const FindOrderForm: React.FC<Props> = ({ initialEmail }) => {
  const fieldId = useId()
  const { user } = useAuth()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)

  const {
    formState: { errors },
    handleSubmit,
    register,
  } = useForm<FormData>({
    defaultValues: {
      email: initialEmail || user?.email,
    },
  })

  const onSubmit = useCallback(async (data: FormData) => {
    setIsSubmitting(true)
    setSubmitError(null)

    try {
      const result = await sendOrderAccessEmail({
        email: data.email,
        orderID: data.orderID,
      })

      if (result.success) {
        trackFindOrder(Boolean(user))
        setSuccess(true)
      } else {
        setSubmitError(result.error || 'Algo deu errado. Por favor, tente novamente.')
      }
    } catch {
      setSubmitError('Algo deu errado. Por favor, tente novamente.')
    } finally {
      setIsSubmitting(false)
    }
  }, [user])

  if (success) {
    return (
      <Fragment>
        <h1 className="mb-4 text-xl">Verifique seu e-mail</h1>
        <div className="prose dark:prose-invert">
          <p>
            {`Se existir um pedido com o e-mail e o número informados, enviamos um e-mail com um link para você visualizar os detalhes do pedido.`}
          </p>
        </div>
      </Fragment>
    )
  }

  return (
    <Fragment>
      <h1 className="mb-4 text-xl">Localizar meu pedido</h1>
      <div className="prose dark:prose-invert mb-8">
        <p>{`Informe seu e-mail e o número do pedido abaixo. Enviaremos um link para você visualizar seu pedido.`}</p>
      </div>
      <form className="flex max-w-lg flex-col gap-8" onSubmit={handleSubmit(onSubmit)}>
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
          <Label htmlFor={`${fieldId}-orderID`} className="mb-2">
            Número do pedido
          </Label>
          <Input
            id={`${fieldId}-orderID`}
            {...register('orderID', {
              required: 'O número do pedido é obrigatório.',
            })}
            type="text"
          />
          {errors.orderID ? <FormError message={errors.orderID.message} /> : null}
        </FormItem>
        {submitError ? <FormError message={submitError} /> : null}
        <Button type="submit" className="self-start" variant="default" disabled={isSubmitting}>
          {isSubmitting ? 'Enviando...' : 'Localizar pedido'}
        </Button>
      </form>
    </Fragment>
  )
}
