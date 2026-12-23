import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    DO $$ BEGIN
      CREATE TYPE "public"."enum_auction_notifications_kind" AS ENUM(
        'outbid',
        'won_buyer',
        'won_farm',
        'approval_requested',
        'approval_decision'
      );
    EXCEPTION
      WHEN duplicate_object THEN null;
    END $$;

    DO $$ BEGIN
      CREATE TYPE "public"."enum_auction_notifications_status" AS ENUM(
        'pending',
        'processing',
        'sent',
        'failed'
      );
    EXCEPTION
      WHEN duplicate_object THEN null;
    END $$;

    CREATE TABLE IF NOT EXISTS "auction_notifications" (
      "id" serial PRIMARY KEY NOT NULL,
      "dedupe_key" varchar NOT NULL,
      "kind" "enum_auction_notifications_kind" NOT NULL,
      "status" "enum_auction_notifications_status" DEFAULT 'pending' NOT NULL,
      "recipient" varchar NOT NULL,
      "subject" varchar NOT NULL,
      "body" varchar NOT NULL,
      "auction_id" integer,
      "order_id" integer,
      "buyer_id" integer,
      "attempts" numeric DEFAULT 0 NOT NULL,
      "max_attempts" numeric DEFAULT 5 NOT NULL,
      "next_attempt_at" timestamp(3) with time zone NOT NULL,
      "sent_at" timestamp(3) with time zone,
      "last_error" varchar,
      "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
    );

    DO $$ BEGIN
      ALTER TABLE "auction_notifications"
        ADD CONSTRAINT "auction_notifications_auction_id_auctions_id_fk"
        FOREIGN KEY ("auction_id") REFERENCES "public"."auctions"("id") ON DELETE set null ON UPDATE no action;
    EXCEPTION
      WHEN duplicate_object THEN null;
    END $$;

    DO $$ BEGIN
      ALTER TABLE "auction_notifications"
        ADD CONSTRAINT "auction_notifications_order_id_orders_id_fk"
        FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE set null ON UPDATE no action;
    EXCEPTION
      WHEN duplicate_object THEN null;
    END $$;

    DO $$ BEGIN
      ALTER TABLE "auction_notifications"
        ADD CONSTRAINT "auction_notifications_buyer_id_users_id_fk"
        FOREIGN KEY ("buyer_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
    EXCEPTION
      WHEN duplicate_object THEN null;
    END $$;

    CREATE UNIQUE INDEX IF NOT EXISTS "auction_notifications_dedupe_key_idx" ON "auction_notifications" USING btree ("dedupe_key");
    CREATE INDEX IF NOT EXISTS "auction_notifications_status_idx" ON "auction_notifications" USING btree ("status");
    CREATE INDEX IF NOT EXISTS "auction_notifications_auction_idx" ON "auction_notifications" USING btree ("auction_id");
    CREATE INDEX IF NOT EXISTS "auction_notifications_order_idx" ON "auction_notifications" USING btree ("order_id");
    CREATE INDEX IF NOT EXISTS "auction_notifications_buyer_idx" ON "auction_notifications" USING btree ("buyer_id");
    CREATE INDEX IF NOT EXISTS "auction_notifications_next_attempt_at_idx" ON "auction_notifications" USING btree ("next_attempt_at");
    CREATE INDEX IF NOT EXISTS "auction_notifications_updated_at_idx" ON "auction_notifications" USING btree ("updated_at");
    CREATE INDEX IF NOT EXISTS "auction_notifications_created_at_idx" ON "auction_notifications" USING btree ("created_at");
    CREATE INDEX IF NOT EXISTS "status_nextAttemptAt_idx" ON "auction_notifications" USING btree ("status","next_attempt_at");
    CREATE INDEX IF NOT EXISTS "auction_status_idx" ON "auction_notifications" USING btree ("auction_id","status");

    ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "auction_notifications_id" integer;

    DO $$ BEGIN
      ALTER TABLE "payload_locked_documents_rels"
        ADD CONSTRAINT "payload_locked_documents_rels_auction_notifications_fk"
        FOREIGN KEY ("auction_notifications_id") REFERENCES "public"."auction_notifications"("id") ON DELETE cascade ON UPDATE no action;
    EXCEPTION
      WHEN duplicate_object THEN null;
    END $$;

    CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_auction_notifications_id_idx"
      ON "payload_locked_documents_rels" USING btree ("auction_notifications_id");

    CREATE TABLE IF NOT EXISTS "rate_limit_buckets" (
      "key" varchar PRIMARY KEY NOT NULL,
      "count" integer NOT NULL,
      "reset_at" timestamp(3) with time zone NOT NULL
    );

    CREATE INDEX IF NOT EXISTS "rate_limit_buckets_reset_at_idx"
      ON "rate_limit_buckets" USING btree ("reset_at");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP INDEX IF EXISTS "rate_limit_buckets_reset_at_idx";
    DROP TABLE IF EXISTS "rate_limit_buckets";
    ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_auction_notifications_fk";
    DROP INDEX IF EXISTS "payload_locked_documents_rels_auction_notifications_id_idx";
    ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "auction_notifications_id";
    DROP TABLE IF EXISTS "auction_notifications";
    DROP TYPE IF EXISTS "public"."enum_auction_notifications_status";
    DROP TYPE IF EXISTS "public"."enum_auction_notifications_kind";
  `)
}
