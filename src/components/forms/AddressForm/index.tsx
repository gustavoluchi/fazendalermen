'use client'
import type React from 'react'
import { useCallback, useId } from 'react'
import { useForm } from 'react-hook-form'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAddresses } from '@payloadcms/plugin-ecommerce/client/react'
import { defaultCountries as supportedCountries } from '@payloadcms/plugin-ecommerce/client/react'
import type { Address, Config } from '@/payload-types'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

import { titles } from './constants'
import { Button } from '@/components/ui/button'
import { deepMergeSimple } from 'payload/shared'
import { FormError } from '@/components/forms/FormError'
import { FormItem } from '@/components/forms/FormItem'

type AddressFormValues = {
  title?: string | null
  firstName?: string | null
  lastName?: string | null
  company?: string | null
  addressLine1?: string | null
  addressLine2?: string | null
  city?: string | null
  state?: string | null
  postalCode?: string | null
  country?: string | null
  phone?: string | null
}

type Props = {
  addressID?: Config['db']['defaultIDType']
  initialData?: Omit<Address, 'country' | 'id' | 'updatedAt' | 'createdAt'> & { country?: string }
  callback?: (data: Partial<Address>) => void
  /**
   * If true, the form will not submit to the API.
   */
  skipSubmission?: boolean
}

export const AddressForm: React.FC<Props> = ({
  addressID,
  initialData,
  callback,
  skipSubmission,
}) => {
  const fieldId = useId()
  const {
    register,
    handleSubmit,
    formState: { errors },
    setValue,
  } = useForm<AddressFormValues>({
    defaultValues: {
      country: 'BR',
      ...initialData,
    },
  })

  const { createAddress, updateAddress } = useAddresses()

  const onSubmit = useCallback(
    async (data: AddressFormValues) => {
      const newData = deepMergeSimple(initialData || {}, data)

      if (!skipSubmission) {
        if (addressID) {
          await updateAddress(addressID, newData)
        } else {
          await createAddress(newData)
        }
      }

      if (callback) {
        callback(newData)
      }
    },
    [initialData, skipSubmission, callback, addressID, updateAddress, createAddress],
  )

  return (
    <form onSubmit={handleSubmit(onSubmit)}>
      <div className="mb-8 flex flex-col gap-4">
        <div className="flex flex-col gap-4 md:flex-row">
          <FormItem className="shrink">
            <Label htmlFor={`${fieldId}-title`}>Tratamento</Label>

            <Select
              {...register('title')}
              onValueChange={(value) => {
                setValue('title', value, { shouldValidate: true })
              }}
              defaultValue={initialData?.title || ''}
            >
              <SelectTrigger id={`${fieldId}-title`}>
                <SelectValue placeholder="Tratamento" />
              </SelectTrigger>
              <SelectContent>
                {titles.map((title) => (
                  <SelectItem key={title} value={title}>
                    {title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {errors.title ? <FormError message={errors.title.message} /> : null}
          </FormItem>

          <FormItem>
            <Label htmlFor={`${fieldId}-firstName`}>Nome*</Label>
            <Input
              id={`${fieldId}-firstName`}
              autoComplete="given-name"
              {...register('firstName', { required: 'O nome é obrigatório.' })}
            />
            {errors.firstName ? <FormError message={errors.firstName.message} /> : null}
          </FormItem>

          <FormItem>
            <Label htmlFor={`${fieldId}-lastName`}>Sobrenome*</Label>
            <Input
              autoComplete="family-name"
              id={`${fieldId}-lastName`}
              {...register('lastName', { required: 'O sobrenome é obrigatório.' })}
            />
            {errors.lastName ? <FormError message={errors.lastName.message} /> : null}
          </FormItem>
        </div>

        <FormItem>
          <Label htmlFor={`${fieldId}-phone`}>Telefone</Label>
          <Input type="tel" id={`${fieldId}-phone`} autoComplete="mobile tel" {...register('phone')} />
          {errors.phone ? <FormError message={errors.phone.message} /> : null}
        </FormItem>

        <FormItem>
          <Label htmlFor={`${fieldId}-company`}>Empresa</Label>
          <Input id={`${fieldId}-company`} autoComplete="organization" {...register('company')} />
          {errors.company ? <FormError message={errors.company.message} /> : null}
        </FormItem>

        <FormItem>
          <Label htmlFor={`${fieldId}-addressLine1`}>Endereço*</Label>
          <Input
            id={`${fieldId}-addressLine1`}
            autoComplete="address-line1"
            {...register('addressLine1', { required: 'O endereço é obrigatório.' })}
          />
          {errors.addressLine1 ? <FormError message={errors.addressLine1.message} /> : null}
        </FormItem>

        <FormItem>
          <Label htmlFor={`${fieldId}-addressLine2`}>Complemento / Bairro</Label>
          <Input
            id={`${fieldId}-addressLine2`}
            autoComplete="address-line2"
            {...register('addressLine2')}
          />
          {errors.addressLine2 ? <FormError message={errors.addressLine2.message} /> : null}
        </FormItem>

        <FormItem>
          <Label htmlFor={`${fieldId}-city`}>Cidade*</Label>
          <Input
            id={`${fieldId}-city`}
            autoComplete="address-level2"
            {...register('city', { required: 'A cidade é obrigatória.' })}
          />
          {errors.city ? <FormError message={errors.city.message} /> : null}
        </FormItem>

        <FormItem>
          <Label htmlFor={`${fieldId}-state`}>Estado</Label>
          <Input id={`${fieldId}-state`} autoComplete="address-level1" {...register('state')} />
          {errors.state ? <FormError message={errors.state.message} /> : null}
        </FormItem>

        <FormItem>
          <Label htmlFor={`${fieldId}-postalCode`}>CEP*</Label>
          <Input
            id={`${fieldId}-postalCode`}
            {...register('postalCode', { required: 'O CEP é obrigatório.' })}
          />
          {errors.postalCode ? <FormError message={errors.postalCode.message} /> : null}
        </FormItem>

        <FormItem>
          <Label htmlFor={`${fieldId}-country`}>País*</Label>

          <Select
            {...register('country', {
              required: 'O país é obrigatório.',
            })}
            onValueChange={(value) => {
              setValue('country', value, { shouldValidate: true })
            }}
            required
            defaultValue={initialData?.country || 'BR'}
          >
            <SelectTrigger id={`${fieldId}-country`} className="w-full">
              <SelectValue placeholder="País" />
            </SelectTrigger>
            <SelectContent>
              {supportedCountries.map((country) => {
                const value = typeof country === 'string' ? country : country.value
                const label =
                  value === 'BR'
                    ? 'Brasil'
                    : typeof country === 'string'
                      ? country
                      : typeof country.label === 'string'
                        ? country.label
                        : value

                return (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                )
              })}
            </SelectContent>
          </Select>
          {errors.country ? <FormError message={errors.country.message} /> : null}
        </FormItem>
      </div>

      <Button type="submit">Salvar</Button>
    </form>
  )
}
