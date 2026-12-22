import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "auctions" ADD COLUMN "label" varchar;
  ALTER TABLE "auction_approvals" ADD COLUMN "label" varchar;
  CREATE INDEX "status_endsAt_idx" ON "auctions" USING btree ("status","ends_at");
  CREATE UNIQUE INDEX "auction_amount_idx" ON "auction_bids" USING btree ("auction_id","amount");
  CREATE INDEX "auction_buyer_idx" ON "auction_bids" USING btree ("auction_id","buyer_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP INDEX "status_endsAt_idx";
  DROP INDEX "auction_amount_idx";
  DROP INDEX "auction_buyer_idx";
  ALTER TABLE "auctions" DROP COLUMN "label";
  ALTER TABLE "auction_approvals" DROP COLUMN "label";`)
}
