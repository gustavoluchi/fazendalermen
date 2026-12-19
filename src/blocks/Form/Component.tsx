'use client'
import type { Form as FormType } from '@payloadcms/plugin-form-builder/types'

import { useRouter } from 'next/navigation'
import type React from 'react'
import { useCallback, useState } from 'react'
import { useForm, FormProvider } from 'react-hook-form'
import { RichText } from '@/components/RichText'
import { Button } from '@/components/ui/button'
import type { SerializedEditorState } from '@payloadcms/richtext-lexical/lexical'

import { buildInitialFormState } from './buildInitialFormState'
import { fields } from './fields'
import { trackContactFormSubmit } from '@/lib/analytics'
import { getClientSideURL } from '@/utilities/getURL'
import type { DefaultDocumentIDType } from 'payload'

export type Value = unknown

export interface Property {
  [key: string]: Value
}

export interface Data {
  [key: string]: Property | Property[]
}

export type FormBlockType = {
  blockName?: string
  blockType?: 'formBlock'
  enableIntro: boolean
  form: FormType
  introContent?: SerializedEditorState
}

export const FormBlock: React.FC<
  FormBlockType & {
    id?: DefaultDocumentIDType
  }
> = (props) => {
  const {
    enableIntro,
    form: formFromProps,
    form: { id: formID, confirmationMessage, confirmationType, redirect, submitButtonLabel } = {},
    introContent,
  } = props

  const formMethods = useForm<Data>({
    defaultValues: buildInitialFormState(formFromProps.fields) as unknown as Data,
  })
  const {
    control,
    formState: { errors },
    handleSubmit,
    register,
  } = formMethods

  const [isLoading, setIsLoading] = useState(false)
  const [hasSubmitted, setHasSubmitted] = useState<boolean>()
  const [honeypot, setHoneypot] = useState('')
  const [error, setError] = useState<{ message: string; status?: string } | undefined>()
  const router = useRouter()

  const onSubmit = useCallback(
    (data: Data) => {
      let loadingTimerID: ReturnType<typeof setTimeout>
      const submitForm = async () => {
        setError(undefined)

        const dataToSend = [
          ...Object.entries(data).map(([name, value]) => ({
            field: name,
            value,
          })),
          {
            field: 'website',
            value: honeypot,
          },
        ]

        // delay loading indicator by 1s
        loadingTimerID = setTimeout(() => {
          setIsLoading(true)
        }, 1000)

        try {
          const req = await fetch(`${getClientSideURL()}/api/form-submissions`, {
            body: JSON.stringify({
              form: formID,
              submissionData: dataToSend,
            }),
            headers: {
              'Content-Type': 'application/json',
            },
            method: 'POST',
          })

          const res = await req.json()

          clearTimeout(loadingTimerID)

          if (req.status >= 400) {
            setIsLoading(false)

            setError({
              message: res.errors?.[0]?.message || 'Erro interno do servidor.',
              status: res.status,
            })

            return
          }

          setIsLoading(false)
          setHasSubmitted(true)
          trackContactFormSubmit({
            formId: formID,
            formName: formFromProps?.title,
          })

          if (confirmationType === 'redirect' && redirect) {
            const { url } = redirect

            const redirectUrl = url

            if (redirectUrl) router.push(redirectUrl)
          }
        } catch {
          clearTimeout(loadingTimerID)
          setIsLoading(false)
          setError({
            message: 'Não foi possível enviar o formulário. Tente novamente.',
          })
        }
      }

      void submitForm()
    },
    [router, formID, formFromProps?.title, redirect, confirmationType, honeypot],
  )

  return (
    <div className="container lg:max-w-3xl">
      {enableIntro && introContent && !hasSubmitted && (
        <RichText className="mb-8 lg:mb-12" data={introContent} enableGutter={false} />
      )}
      <div className="border-border rounded-[0.8rem] border p-4 lg:p-6">
        <FormProvider {...formMethods}>
          {!isLoading && hasSubmitted && confirmationType === 'message' && (
            <RichText data={confirmationMessage} />
          )}
          {isLoading && !hasSubmitted && <p>Enviando, aguarde...</p>}
          {error ? <div>{`${error.status || '500'}: ${error.message || ''}`}</div> : null}
          {!hasSubmitted && (
            <form id={formID} onSubmit={handleSubmit(onSubmit)}>
              <input
                aria-hidden="true"
                autoComplete="off"
                className="hidden"
                name="website"
                onChange={(event) => setHoneypot(event.target.value)}
                tabIndex={-1}
                type="text"
                value={honeypot}
              />
              <div className="mb-4 last:mb-0">
                {formFromProps?.fields?.map((field) => {
                    const Field = fields?.[field.blockType as keyof typeof fields] as
                      | React.ComponentType<Record<string, unknown>>
                      | undefined

                    if (Field) {
                      const fieldKey = String(
                        ('id' in field && field.id) ||
                          ('name' in field && field.name) ||
                          field.blockType,
                      )
                      return (
                        <div className="mb-6 last:mb-0" key={fieldKey}>
                          <Field
                            form={formFromProps}
                            {...field}
                            {...formMethods}
                            control={control}
                            errors={errors}
                            register={register}
                          />
                        </div>
                      )
                    }
                    return null
                  })}
              </div>

              <Button form={formID} type="submit" variant="default">
                {submitButtonLabel || 'Enviar'}
              </Button>
            </form>
          )}
        </FormProvider>
      </div>
    </div>
  )
}
