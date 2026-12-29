'use client'

import type React from 'react'

import { openCookiePreferences } from '@/lib/analytics'

export const CookiePreferencesButton: React.FC = () => {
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
