'use client'

import type React from 'react'

import { GA_MEASUREMENT_ID, openCookiePreferences } from '@/lib/analytics'

export const CookiePreferencesButton: React.FC = () => {
  if (!GA_MEASUREMENT_ID) return null

  return (
    <button
      className="w-fit cursor-pointer text-left underline-offset-4 hover:underline"
      onClick={openCookiePreferences}
      type="button"
    >
      Gerenciar cookies
    </button>
  )
}
