import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "orders" ADD COLUMN "ga_client_id" varchar;
    ALTER TABLE "orders" ADD COLUMN "ga_purchase_sent" boolean DEFAULT false;
    ALTER TABLE "auction_bids" ADD COLUMN "ga_client_id" varchar;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "orders" DROP COLUMN "ga_client_id";
    ALTER TABLE "orders" DROP COLUMN "ga_purchase_sent";
    ALTER TABLE "auction_bids" DROP COLUMN "ga_client_id";
  `)
}
