import { nodemailerAdapter } from '@payloadcms/email-nodemailer'
import { resendAdapter } from '@payloadcms/email-resend'
import type { Config } from 'payload'
import { email } from './farmContact'

export const DEFAULT_EMAIL_FROM_ADDRESS = email
export const DEFAULT_EMAIL_FROM_NAME = 'Fazenda Lermen'

export function createEmailAdapter(
  env: Record<string, string | undefined> = process.env,
): NonNullable<Config['email']> {
  const defaultFromAddress = env.EMAIL_FROM_ADDRESS?.trim() || DEFAULT_EMAIL_FROM_ADDRESS
  const defaultFromName = env.EMAIL_FROM_NAME?.trim() || DEFAULT_EMAIL_FROM_NAME
  const resendApiKey = env.RESEND_API_KEY?.trim()

  if (resendApiKey) {
    return resendAdapter({
      apiKey: resendApiKey,
      defaultFromAddress,
      defaultFromName,
    })
  }

  return nodemailerAdapter({
    defaultFromAddress,
    defaultFromName,
    skipVerify: !env.SMTP_HOST,
    transportOptions: env.SMTP_HOST
      ? {
          host: env.SMTP_HOST,
          port: Number(env.SMTP_PORT) || 587,
          auth: {
            user: env.SMTP_USER,
            pass: env.SMTP_PASS,
          },
        }
      : {
          host: '127.0.0.1',
          port: 1025,
        },
  })
}
