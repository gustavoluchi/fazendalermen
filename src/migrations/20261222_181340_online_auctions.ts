import { type MigrateUpArgs, type MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_auctions_status" AS ENUM('scheduled', 'sold', 'noBids', 'cancelled');
  CREATE TYPE "public"."enum_auction_approvals_status" AS ENUM('pending', 'approved', 'declined', 'revoked');
  CREATE TABLE "auctions" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"product_id" integer,
  	"starts_at" timestamp(3) with time zone NOT NULL,
  	"ends_at" timestamp(3) with time zone NOT NULL,
  	"opening_bid" numeric NOT NULL,
  	"increment" numeric NOT NULL,
  	"cancel_reason" varchar,
  	"status" "enum_auctions_status" DEFAULT 'scheduled' NOT NULL,
  	"order_id" integer,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );

  CREATE TABLE "auction_approvals" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"buyer_id" integer NOT NULL,
  	"phone" varchar NOT NULL,
  	"status" "enum_auction_approvals_status" DEFAULT 'pending' NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );

  CREATE TABLE "auction_bids" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"auction_id" integer NOT NULL,
  	"buyer_id" integer NOT NULL,
  	"amount" numeric NOT NULL,
  	"request_key" varchar NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );

  ALTER TABLE "products" ADD COLUMN "auction_only" boolean DEFAULT false;
  ALTER TABLE "_products_v" ADD COLUMN "version_auction_only" boolean DEFAULT false;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "auctions_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "auction_approvals_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "auction_bids_id" integer;
  ALTER TABLE "auctions" ADD CONSTRAINT "auctions_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "auctions" ADD CONSTRAINT "auctions_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "auction_approvals" ADD CONSTRAINT "auction_approvals_buyer_id_users_id_fk" FOREIGN KEY ("buyer_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "auction_bids" ADD CONSTRAINT "auction_bids_auction_id_auctions_id_fk" FOREIGN KEY ("auction_id") REFERENCES "public"."auctions"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "auction_bids" ADD CONSTRAINT "auction_bids_buyer_id_users_id_fk" FOREIGN KEY ("buyer_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "auctions_product_idx" ON "auctions" USING btree ("product_id");
  CREATE INDEX "auctions_ends_at_idx" ON "auctions" USING btree ("ends_at");
  CREATE INDEX "auctions_order_idx" ON "auctions" USING btree ("order_id");
  CREATE INDEX "auctions_updated_at_idx" ON "auctions" USING btree ("updated_at");
  CREATE INDEX "auctions_created_at_idx" ON "auctions" USING btree ("created_at");
  CREATE UNIQUE INDEX "auction_approvals_buyer_idx" ON "auction_approvals" USING btree ("buyer_id");
  CREATE INDEX "auction_approvals_updated_at_idx" ON "auction_approvals" USING btree ("updated_at");
  CREATE INDEX "auction_approvals_created_at_idx" ON "auction_approvals" USING btree ("created_at");
  CREATE INDEX "auction_bids_auction_idx" ON "auction_bids" USING btree ("auction_id");
  CREATE INDEX "auction_bids_buyer_idx" ON "auction_bids" USING btree ("buyer_id");
  CREATE UNIQUE INDEX "auction_bids_request_key_idx" ON "auction_bids" USING btree ("request_key");
  CREATE INDEX "auction_bids_updated_at_idx" ON "auction_bids" USING btree ("updated_at");
  CREATE INDEX "auction_bids_created_at_idx" ON "auction_bids" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_auctions_fk" FOREIGN KEY ("auctions_id") REFERENCES "public"."auctions"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_auction_approvals_fk" FOREIGN KEY ("auction_approvals_id") REFERENCES "public"."auction_approvals"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_auction_bids_fk" FOREIGN KEY ("auction_bids_id") REFERENCES "public"."auction_bids"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_auctions_id_idx" ON "payload_locked_documents_rels" USING btree ("auctions_id");
  CREATE INDEX "payload_locked_documents_rels_auction_approvals_id_idx" ON "payload_locked_documents_rels" USING btree ("auction_approvals_id");
  CREATE INDEX "payload_locked_documents_rels_auction_bids_id_idx" ON "payload_locked_documents_rels" USING btree ("auction_bids_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "auctions" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "auction_approvals" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "auction_bids" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_auctions_fk";

  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_auction_approvals_fk";

  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_auction_bids_fk";

  DROP INDEX "payload_locked_documents_rels_auctions_id_idx";
  DROP INDEX "payload_locked_documents_rels_auction_approvals_id_idx";
  DROP INDEX "payload_locked_documents_rels_auction_bids_id_idx";
  ALTER TABLE "products" DROP COLUMN "auction_only";
  ALTER TABLE "_products_v" DROP COLUMN "version_auction_only";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "auctions_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "auction_approvals_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "auction_bids_id";
  DROP TABLE "auction_bids";
  DROP TABLE "auction_approvals";
  DROP TABLE "auctions";
  DROP TYPE "public"."enum_auctions_status";
  DROP TYPE "public"."enum_auction_approvals_status";`)
}
