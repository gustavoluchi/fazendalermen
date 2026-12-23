import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "phone" varchar;
    UPDATE "users" u
    SET "phone" = a."phone"
    FROM "auction_approvals" a
    WHERE a."buyer_id" = u."id"
      AND (u."phone" IS NULL OR btrim(u."phone") = '')
      AND a."phone" IS NOT NULL
      AND btrim(a."phone") <> '';
    ALTER TABLE "auction_approvals" DROP COLUMN IF EXISTS "phone";
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "auction_approvals" ADD COLUMN IF NOT EXISTS "phone" varchar;
    UPDATE "auction_approvals" a
    SET "phone" = COALESCE(u."phone", '')
    FROM "users" u
    WHERE a."buyer_id" = u."id" AND a."phone" IS NULL;
    ALTER TABLE "users" DROP COLUMN IF EXISTS "phone";
  `)
}
