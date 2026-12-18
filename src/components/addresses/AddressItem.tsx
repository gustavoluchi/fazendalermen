'use client'

import type React from 'react'
import type { Address } from '@/payload-types'
import { CreateAddressModal } from '@/components/addresses/CreateAddressModal'

type Props = {
  address: Partial<Omit<Address, 'country'>> & { country?: string } // Allow address to be partial and entirely optional as this is entirely for display purposes
  /**
   * Completely override the default actions
   */
  actions?: React.ReactNode
  /**
   * Insert elements before the actions
   */
  beforeActions?: React.ReactNode
  /**
   * Insert elements after the actions
   */
  afterActions?: React.ReactNode
  /**
   * Hide all actions
   */
  hideActions?: boolean
}

export const AddressItem: React.FC<Props> = ({
  address,
  actions,
  hideActions = false,
  beforeActions,
  afterActions,
}) => {
  if (!address) {
    return null
  }

  return (
    <div className="flex items-center">
      <div className="grow">
        <p className="font-medium">
          {address.title ? <span>{address.title} </span> : null}
          {address.firstName} {address.lastName}
        </p>
        <p>{address.company ? <span>{address.company} </span> : null}</p>
        <p>{address.phone ? <span>{address.phone}</span> : null}</p>
        <p>
          {address.addressLine1}
          {address.addressLine2 ? <>, {address.addressLine2}</> : null}
        </p>
        <p>
          {address.city}, {address.state} {address.postalCode}
        </p>
        <p>{address.country}</p>
      </div>

      {!hideActions && Boolean(address.id) && (
        <div className="flex shrink flex-col gap-2">
          {actions ? (
            actions
          ) : (
            <>
              {beforeActions}
              {address.id ? (
                <CreateAddressModal
                  addressID={address.id}
                  initialData={address}
                  buttonText={'Editar'}
                  modalTitle={'Editar endereço'}
                />
              ) : null}
              {afterActions}
            </>
          )}
        </div>
      )}
    </div>
  )
}
