import { type MigrateUpArgs, sql } from '@payloadcms/db-postgres'
import { paragraph, richText } from '../endpoints/seed/richText'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  const message = richText([
    paragraph('Nova mensagem recebida pelo formulário de contato do site:'),
    paragraph('Nome: {{full-name}}'),
    paragraph('E-mail: {{email}}'),
    paragraph('Telefone / WhatsApp: {{phone}}'),
    paragraph('Interesse principal: {{interest}}'),
    paragraph('Mensagem: {{message}}'),
  ])

  await db.execute(sql`
    UPDATE auction_notifications
    SET recipient = 'contato@fazendalermen.com.br'
    WHERE kind IN ('approval_requested', 'won_farm')
      AND status IN ('pending', 'processing', 'failed')
      AND lower(trim(recipient)) = 'fazendalermen@hotmail.com'
  `)

  await db.execute(sql`
    UPDATE forms_emails
    SET email_to = CASE WHEN lower(trim(email_to)) = 'fazendalermen@hotmail.com'
                        THEN 'contato@fazendalermen.com.br' ELSE email_to END,
        email_from = 'Fazenda Lermen <contato@fazendalermen.com.br>',
        reply_to = regexp_replace(reply_to, 'fazendalermen@hotmail[.]com', 'contato@fazendalermen.com.br', 'gi')
    WHERE _parent_id IN (SELECT id FROM forms WHERE title = 'Contato — Fazenda Lermen')
  `)

  // Older contact forms only sent a receipt to the visitor.
  await db.execute(sql`
    INSERT INTO forms_emails (_parent_id, _order, id, email_to, email_from, subject, message)
    SELECT f.id, 2, gen_random_uuid()::text,
           'contato@fazendalermen.com.br', 'Fazenda Lermen <contato@fazendalermen.com.br>',
           'Nova mensagem pelo site — Fazenda Lermen', ${JSON.stringify(message)}::jsonb
    FROM forms f
    JOIN forms_emails e ON e._parent_id = f.id
    WHERE f.title = 'Contato — Fazenda Lermen'
    GROUP BY f.id
    HAVING count(*) = 1 AND bool_and(e.email_to = '{{email}}')
  `)
}

export async function down(): Promise<void> {
  // Keep corrected delivery addresses on rollback.
}
