import { type MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TYPE "public"."enum_auction_notifications_kind" ADD VALUE IF NOT EXISTS 'order_created_farm';
    ALTER TYPE "public"."enum_auction_notifications_kind" ADD VALUE IF NOT EXISTS 'order_created_buyer';
    ALTER TYPE "public"."enum_auction_notifications_kind" ADD VALUE IF NOT EXISTS 'order_status_changed';
  `)
}

export async function down(): Promise<void> {
  // PostgreSQL enum values cannot be dropped safely without recreating the type.
}
