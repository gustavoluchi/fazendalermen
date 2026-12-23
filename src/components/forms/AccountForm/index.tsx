'use client'

import { useRouter } from 'next/navigation'
import type React from 'react'
import { Fragment, useCallback, useEffect, useId, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { FormError } from '@/components/forms/FormError'
import { FormItem } from '@/components/forms/FormItem'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { authClient } from '@/lib/auth/client'
import { normalizeBuyerPhone, phoneError } from '@/lib/buyerPhone'
import type { User } from '@/payload-types'
import { useAuth } from '@/providers/Auth'
import { EmailVerification } from './EmailVerification'

type FormData = {
  currentPassword: string
  email: string
  name: User['name']
  phone: string
  password: string
  passwordConfirm: string
}

type PasskeyRecord = {
  createdAt?: Date | string
  id: string
  name?: string | null
}

export const AccountForm: React.FC = () => {
  const fieldId = useId()
  const { setUser, user } = useAuth()
  const [changePassword, setChangePassword] = useState(false)
  const [passkeys, setPasskeys] = useState<PasskeyRecord[]>([])
  const [passkeyBusy, setPasskeyBusy] = useState(false)

  const {
    formState: { errors, isLoading, isSubmitting, isDirty },
    handleSubmit,
    register,
    reset,
    watch,
  } = useForm<FormData>()

  const password = useRef({})
  password.current = watch('password', '')

  const router = useRouter()

  const loadPasskeys = useCallback(async () => {
    try {
      const res = await authClient.passkey.listUserPasskeys()
      if (res?.data && Array.isArray(res.data)) {
        setPasskeys(res.data as PasskeyRecord[])
      }
    } catch {
      // Ignore if browser/session cannot list passkeys yet
    }
  }, [])

  const onSubmit = useCallback(
    async (data: FormData) => {
      if (!user) return

      if (changePassword) {
        const { error } = await authClient.changePassword({
          currentPassword: data.currentPassword,
          newPassword: data.password,
          revokeOtherSessions: true,
        })

        if (error) {
          toast.error(
            'Não foi possível alterar sua senha. Confira a senha atual e tente novamente.',
          )
          return
        }

        toast.success('Senha alterada com sucesso.')
        setChangePassword(false)
        reset({
          currentPassword: '',
          name: user.name,
          email: user.email,
          phone: user.phone ?? '',
          password: '',
          passwordConfirm: '',
        })
        return
      }

      const phone = data.phone.trim()
        ? (normalizeBuyerPhone(data.phone) ?? data.phone.trim())
        : null

      const response = await fetch(`/api/users/${user.id}`, {
        body: JSON.stringify({
          name: data.name,
          email: data.email,
          phone,
        }),
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        method: 'PATCH',
      })

      if (response.ok) {
        const json = await response.json()
        setUser(json.doc)
        toast.success('Conta atualizada com sucesso.')
        reset({
          currentPassword: '',
          name: json.doc.name,
          email: json.doc.email,
          phone: json.doc.phone ?? '',
          password: '',
          passwordConfirm: '',
        })
      } else {
        toast.error('Ocorreu um problema ao atualizar sua conta.')
      }
    },
    [user, setUser, reset, changePassword],
  )

  const handleAddPasskey = useCallback(async () => {
    setPasskeyBusy(true)
    try {
      const res = await authClient.passkey.addPasskey({
        name: `Chave de acesso ${new Date().toLocaleDateString('pt-BR')}`,
      })
      if (res?.error) {
        toast.error('Não foi possível cadastrar a chave de acesso.')
      } else {
        toast.success('Chave de acesso cadastrada com sucesso.')
        await loadPasskeys()
      }
    } catch {
      toast.error('Cadastro de chave de acesso cancelado ou indisponível neste navegador.')
    } finally {
      setPasskeyBusy(false)
    }
  }, [loadPasskeys])

  const handleDeletePasskey = useCallback(
    async (id: string) => {
      setPasskeyBusy(true)
      try {
        const res = await authClient.passkey.deletePasskey({ id })
        if (res?.error) {
          toast.error('Não foi possível remover a chave de acesso.')
        } else {
          toast.success('Chave de acesso removida.')
          await loadPasskeys()
        }
      } finally {
        setPasskeyBusy(false)
      }
    },
    [loadPasskeys],
  )

  useEffect(() => {
    if (user === null) {
      router.push(
        `/entrar?error=${encodeURIComponent(
          'Você precisa estar conectado para visualizar esta página.',
        )}&redirect=${encodeURIComponent('/minha-conta')}`,
      )
    }

    if (user) {
      void changePassword
      reset({
        currentPassword: '',
        name: user.name,
        email: user.email,
        phone: user.phone ?? '',
        password: '',
        passwordConfirm: '',
      })
      void loadPasskeys()
    }
  }, [user, router, reset, changePassword, loadPasskeys])

  return (
    <div className="max-w-xl space-y-12">
      {user ? (
        <EmailVerification key={user.email} email={user.email} verified={!!user.emailVerified} />
      ) : null}
      <form onSubmit={handleSubmit(onSubmit)}>
        {!changePassword ? (
          <Fragment>
            <div className="prose dark:prose-invert mb-8">
              <p className="">
                {'Atualize os dados da sua conta abaixo ou '}
                <Button
                  className="px-0 text-inherit underline hover:cursor-pointer"
                  onClick={() => setChangePassword(!changePassword)}
                  type="button"
                  variant="link"
                >
                  clique aqui
                </Button>
                {' para alterar sua senha.'}
              </p>
            </div>

            <div className="mb-8 flex flex-col gap-8">
              <FormItem>
                <Label htmlFor={`${fieldId}-email`} className="mb-2">
                  Endereço de e-mail
                </Label>
                <Input
                  id={`${fieldId}-email`}
                  {...register('email', { required: 'Por favor, informe um e-mail.' })}
                  type="email"
                />
                {errors.email ? <FormError message={errors.email.message} /> : null}
              </FormItem>

              <FormItem>
                <Label htmlFor={`${fieldId}-name`} className="mb-2">
                  Nome
                </Label>
                <Input
                  id={`${fieldId}-name`}
                  {...register('name', { required: 'Por favor, informe seu nome.' })}
                  type="text"
                />
                {errors.name ? <FormError message={errors.name.message} /> : null}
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
            </div>
          </Fragment>
        ) : (
          <Fragment>
            <div className="prose dark:prose-invert mb-8">
              <p>
                {'Altere sua senha abaixo ou '}
                <Button
                  className="px-0 text-inherit underline hover:cursor-pointer"
                  onClick={() => setChangePassword(!changePassword)}
                  type="button"
                  variant="link"
                >
                  cancelar
                </Button>
                .
              </p>
            </div>

            <div className="mb-8 flex flex-col gap-8">
              <FormItem>
                <Label htmlFor={`${fieldId}-currentPassword`} className="mb-2">
                  Senha atual
                </Label>
                <Input
                  id={`${fieldId}-currentPassword`}
                  {...register('currentPassword', {
                    required: 'Por favor, informe sua senha atual.',
                  })}
                  type="password"
                />
                {errors.currentPassword ? (
                  <FormError message={errors.currentPassword.message} />
                ) : null}
              </FormItem>

              <FormItem>
                <Label htmlFor={`${fieldId}-password`} className="mb-2">
                  Nova senha
                </Label>
                <Input
                  id={`${fieldId}-password`}
                  {...register('password', {
                    required: 'Por favor, informe uma nova senha.',
                    minLength: {
                      value: 8,
                      message: 'A senha deve ter pelo menos 8 caracteres.',
                    },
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
                    required: 'Por favor, confirme sua nova senha.',
                    validate: (value) => value === password.current || 'As senhas não conferem',
                  })}
                  type="password"
                />
                {errors.passwordConfirm ? (
                  <FormError message={errors.passwordConfirm.message} />
                ) : null}
              </FormItem>
            </div>
          </Fragment>
        )}
        <Button disabled={isLoading || isSubmitting || !isDirty} type="submit" variant="default">
          {isLoading || isSubmitting
            ? 'Processando...'
            : changePassword
              ? 'Alterar senha'
              : 'Atualizar conta'}
        </Button>
      </form>

      <div className="space-y-4 border-t pt-8">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="text-lg font-medium">Chaves de acesso</h3>
            <p className="text-muted-foreground text-sm">
              Use uma chave de acesso para entrar sem senha neste dispositivo.
            </p>
          </div>
          <Button disabled={passkeyBusy} onClick={handleAddPasskey} type="button" variant="outline">
            {passkeyBusy ? 'Aguarde...' : 'Adicionar chave de acesso'}
          </Button>
        </div>

        {passkeys.length > 0 && (
          <ul className="divide-y rounded-md border">
            {passkeys.map((item) => (
              <li key={item.id} className="flex items-center justify-between px-4 py-3 text-sm">
                <span>
                  {item.name?.replace(
                    /^(?:Passkey|Key)(?=$| \d{2}\/\d{2}\/\d{4}$)/i,
                    'Chave de acesso',
                  ) || 'Chave de acesso sem nome'}
                </span>
                <Button
                  disabled={passkeyBusy}
                  onClick={() => handleDeletePasskey(item.id)}
                  size="sm"
                  type="button"
                  variant="ghost"
                >
                  Remover
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
