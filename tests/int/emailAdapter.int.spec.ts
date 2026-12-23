import { describe, expect, it, vi } from 'vitest'
import { contactFormData } from '@/endpoints/seed/contact-form'
import { email } from '@/lib/farmContact'
import {
  createEmailAdapter,
  DEFAULT_EMAIL_FROM_ADDRESS,
  DEFAULT_EMAIL_FROM_NAME,
} from '@/lib/emailAdapter'

const mockPayloadArgs = () => ({
  payload: {
    logger: {
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    },
  } as never,
})

describe('createEmailAdapter', () => {
  it('uses Resend REST adapter with defaults when RESEND_API_KEY is set', async () => {
    const adapter = (await createEmailAdapter({ RESEND_API_KEY: 're_test_123' }))(mockPayloadArgs())

    expect(adapter.name).toBe('resend-rest')
    expect(adapter.defaultFromAddress).toBe(DEFAULT_EMAIL_FROM_ADDRESS)
    expect(adapter.defaultFromName).toBe(DEFAULT_EMAIL_FROM_NAME)
  })

  it('falls back to Nodemailer when RESEND_API_KEY is missing or whitespace', async () => {
    const missing = (await createEmailAdapter({}))(mockPayloadArgs())
    const blank = (await createEmailAdapter({ RESEND_API_KEY: '   ' }))(mockPayloadArgs())

    expect(missing.name).toBe('nodemailer')
    expect(missing.defaultFromAddress).toBe(DEFAULT_EMAIL_FROM_ADDRESS)
    expect(missing.defaultFromName).toBe(DEFAULT_EMAIL_FROM_NAME)

    expect(blank.name).toBe('nodemailer')
  })

  it('respects trimmed EMAIL_FROM_ADDRESS and EMAIL_FROM_NAME overrides on both adapters', async () => {
    const resend = (
      await createEmailAdapter({
        RESEND_API_KEY: ' re_test_123 ',
        EMAIL_FROM_ADDRESS: ' pedidos@fazendalermen.com.br ',
        EMAIL_FROM_NAME: ' Equipe Fazenda Lermen ',
      })
    )(mockPayloadArgs())

    const nodemailer = (
      await createEmailAdapter({
        EMAIL_FROM_ADDRESS: ' pedidos@fazendalermen.com.br ',
        EMAIL_FROM_NAME: ' Equipe Fazenda Lermen ',
      })
    )(mockPayloadArgs())

    expect(resend.name).toBe('resend-rest')
    expect(resend.defaultFromAddress).toBe('pedidos@fazendalermen.com.br')
    expect(resend.defaultFromName).toBe('Equipe Fazenda Lermen')

    expect(nodemailer.name).toBe('nodemailer')
    expect(nodemailer.defaultFromAddress).toBe('pedidos@fazendalermen.com.br')
    expect(nodemailer.defaultFromName).toBe('Equipe Fazenda Lermen')
  })
})

describe('farm contact emails', () => {
  it('sends a receipt to the visitor and a notification to the public farm address', () => {
    expect(email).toBe('contato@fazendalermen.com.br')
    expect(DEFAULT_EMAIL_FROM_ADDRESS).toBe(email)
    expect(DEFAULT_EMAIL_FROM_NAME).toBe('Fazenda Lermen')
    const emailFrom = `Fazenda Lermen <${email}>`
    expect(contactFormData().emails).toMatchObject([
      { emailFrom, emailTo: '{{email}}' },
      { emailFrom, emailTo: email },
    ])
  })
})
