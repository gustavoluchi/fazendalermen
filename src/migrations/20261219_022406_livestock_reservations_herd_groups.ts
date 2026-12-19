import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_products_livestock_sex" AS ENUM('macho', 'femea', 'misto');
  CREATE TYPE "public"."enum_products_livestock_pregnancy_status" AS ENUM('nao-aplicavel', 'prenhe', 'vazia', 'exposta');
  CREATE TYPE "public"."enum_products_availability" AS ENUM('available', 'reserved', 'sold');
  CREATE TYPE "public"."enum__products_v_version_livestock_sex" AS ENUM('macho', 'femea', 'misto');
  CREATE TYPE "public"."enum__products_v_version_livestock_pregnancy_status" AS ENUM('nao-aplicavel', 'prenhe', 'vazia', 'exposta');
  CREATE TYPE "public"."enum__products_v_version_availability" AS ENUM('available', 'reserved', 'sold');
  ALTER TYPE "public"."enum_orders_status" ADD VALUE 'awaiting_payment' BEFORE 'completed';
  ALTER TYPE "public"."enum_orders_status" ADD VALUE 'partial_payment' BEFORE 'completed';
  ALTER TYPE "public"."enum_orders_status" ADD VALUE 'reserved' BEFORE 'completed';
  ALTER TYPE "public"."enum_orders_status" ADD VALUE 'documentation' BEFORE 'completed';
  ALTER TYPE "public"."enum_orders_status" ADD VALUE 'awaiting_pickup' BEFORE 'completed';
  ALTER TYPE "public"."enum_orders_status" ADD VALUE 'in_transit' BEFORE 'completed';
  CREATE TABLE "herd_groups" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL,
  	"total_heads" numeric DEFAULT 0 NOT NULL,
  	"notes" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "products_livestock_registration_certificates" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"label" varchar,
  	"file_id" integer
  );
  
  CREATE TABLE "products_livestock_videos" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"title" varchar,
  	"video_id" integer,
  	"external_url" varchar
  );
  
  CREATE TABLE "_products_v_version_livestock_registration_certificates" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"label" varchar,
  	"file_id" integer,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_products_v_version_livestock_videos" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"title" varchar,
  	"video_id" integer,
  	"external_url" varchar,
  	"_uuid" varchar
  );
  
  ALTER TABLE "variants" ADD COLUMN "head_count" numeric DEFAULT 1;
  ALTER TABLE "_variants_v" ADD COLUMN "version_head_count" numeric DEFAULT 1;
  ALTER TABLE "products" ADD COLUMN "livestock_sex" "enum_products_livestock_sex";
  ALTER TABLE "products" ADD COLUMN "livestock_birth_date" timestamp(3) with time zone;
  ALTER TABLE "products" ADD COLUMN "livestock_weighed_at" timestamp(3) with time zone;
  ALTER TABLE "products" ADD COLUMN "livestock_sire" varchar;
  ALTER TABLE "products" ADD COLUMN "livestock_dam" varchar;
  ALTER TABLE "products" ADD COLUMN "livestock_pedigree" varchar;
  ALTER TABLE "products" ADD COLUMN "livestock_pregnancy_status" "enum_products_livestock_pregnancy_status";
  ALTER TABLE "products" ADD COLUMN "livestock_reproductive_evaluation" varchar;
  ALTER TABLE "products" ADD COLUMN "livestock_genetic_evaluation" varchar;
  ALTER TABLE "products" ADD COLUMN "livestock_training_achievements" varchar;
  ALTER TABLE "products" ADD COLUMN "availability" "enum_products_availability" DEFAULT 'available';
  ALTER TABLE "products" ADD COLUMN "featured" boolean DEFAULT false;
  ALTER TABLE "products" ADD COLUMN "negotiable_price" boolean DEFAULT false;
  ALTER TABLE "products" ADD COLUMN "sold_at" timestamp(3) with time zone;
  ALTER TABLE "products" ADD COLUMN "herd_group_id" integer;
  ALTER TABLE "products" ADD COLUMN "head_count" numeric DEFAULT 1;
  ALTER TABLE "_products_v" ADD COLUMN "version_livestock_sex" "enum__products_v_version_livestock_sex";
  ALTER TABLE "_products_v" ADD COLUMN "version_livestock_birth_date" timestamp(3) with time zone;
  ALTER TABLE "_products_v" ADD COLUMN "version_livestock_weighed_at" timestamp(3) with time zone;
  ALTER TABLE "_products_v" ADD COLUMN "version_livestock_sire" varchar;
  ALTER TABLE "_products_v" ADD COLUMN "version_livestock_dam" varchar;
  ALTER TABLE "_products_v" ADD COLUMN "version_livestock_pedigree" varchar;
  ALTER TABLE "_products_v" ADD COLUMN "version_livestock_pregnancy_status" "enum__products_v_version_livestock_pregnancy_status";
  ALTER TABLE "_products_v" ADD COLUMN "version_livestock_reproductive_evaluation" varchar;
  ALTER TABLE "_products_v" ADD COLUMN "version_livestock_genetic_evaluation" varchar;
  ALTER TABLE "_products_v" ADD COLUMN "version_livestock_training_achievements" varchar;
  ALTER TABLE "_products_v" ADD COLUMN "version_availability" "enum__products_v_version_availability" DEFAULT 'available';
  ALTER TABLE "_products_v" ADD COLUMN "version_featured" boolean DEFAULT false;
  ALTER TABLE "_products_v" ADD COLUMN "version_negotiable_price" boolean DEFAULT false;
  ALTER TABLE "_products_v" ADD COLUMN "version_sold_at" timestamp(3) with time zone;
  ALTER TABLE "_products_v" ADD COLUMN "version_herd_group_id" integer;
  ALTER TABLE "_products_v" ADD COLUMN "version_head_count" numeric DEFAULT 1;
  ALTER TABLE "orders" ADD COLUMN "deposit_amount" numeric;
  ALTER TABLE "orders" ADD COLUMN "deposit_paid" boolean DEFAULT false;
  ALTER TABLE "orders" ADD COLUMN "reservation_expires_at" timestamp(3) with time zone;
  ALTER TABLE "orders" ADD COLUMN "negotiated_amount" numeric;
  ALTER TABLE "orders" ADD COLUMN "freight_quote_amount" numeric;
  ALTER TABLE "orders" ADD COLUMN "freight_notes" varchar;
  ALTER TABLE "orders" ADD COLUMN "stock_deducted" boolean DEFAULT false;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "herd_groups_id" integer;
  ALTER TABLE "products_livestock_registration_certificates" ADD CONSTRAINT "products_livestock_registration_certificates_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "products_livestock_registration_certificates" ADD CONSTRAINT "products_livestock_registration_certificates_file_i_2cb0feb7_fk" FOREIGN KEY ("file_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "products_livestock_videos" ADD CONSTRAINT "products_livestock_videos_video_id_media_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "products_livestock_videos" ADD CONSTRAINT "products_livestock_videos_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_products_v_version_livestock_registration_certificates" ADD CONSTRAINT "_products_v_version_livestock_registration_certific_868089dd_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_products_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_products_v_version_livestock_registration_certificates" ADD CONSTRAINT "_products_v_version_livestock_registration_certific_6e16f936_fk" FOREIGN KEY ("file_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_products_v_version_livestock_videos" ADD CONSTRAINT "_products_v_version_livestock_videos_video_id_media_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_products_v_version_livestock_videos" ADD CONSTRAINT "_products_v_version_livestock_videos_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_products_v"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "herd_groups_updated_at_idx" ON "herd_groups" USING btree ("updated_at");
  CREATE INDEX "herd_groups_created_at_idx" ON "herd_groups" USING btree ("created_at");
  CREATE INDEX "products_livestock_registration_certificates_order_idx" ON "products_livestock_registration_certificates" USING btree ("_order");
  CREATE INDEX "products_livestock_registration_certificates_parent_id_idx" ON "products_livestock_registration_certificates" USING btree ("_parent_id");
  CREATE INDEX "products_livestock_registration_certificates_file_idx" ON "products_livestock_registration_certificates" USING btree ("file_id");
  CREATE INDEX "products_livestock_videos_order_idx" ON "products_livestock_videos" USING btree ("_order");
  CREATE INDEX "products_livestock_videos_parent_id_idx" ON "products_livestock_videos" USING btree ("_parent_id");
  CREATE INDEX "products_livestock_videos_video_idx" ON "products_livestock_videos" USING btree ("video_id");
  CREATE INDEX "_products_v_version_livestock_registration_certifi_ab340991_idx" ON "_products_v_version_livestock_registration_certificates" USING btree ("_order");
  CREATE INDEX "_products_v_version_livestock_registration_certifi_8fee840d_idx" ON "_products_v_version_livestock_registration_certificates" USING btree ("_parent_id");
  CREATE INDEX "_products_v_version_livestock_registration_certificates__idx" ON "_products_v_version_livestock_registration_certificates" USING btree ("file_id");
  CREATE INDEX "_products_v_version_livestock_videos_order_idx" ON "_products_v_version_livestock_videos" USING btree ("_order");
  CREATE INDEX "_products_v_version_livestock_videos_parent_id_idx" ON "_products_v_version_livestock_videos" USING btree ("_parent_id");
  CREATE INDEX "_products_v_version_livestock_videos_video_idx" ON "_products_v_version_livestock_videos" USING btree ("video_id");
  ALTER TABLE "products" ADD CONSTRAINT "products_herd_group_id_herd_groups_id_fk" FOREIGN KEY ("herd_group_id") REFERENCES "public"."herd_groups"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_products_v" ADD CONSTRAINT "_products_v_version_herd_group_id_herd_groups_id_fk" FOREIGN KEY ("version_herd_group_id") REFERENCES "public"."herd_groups"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_herd_groups_fk" FOREIGN KEY ("herd_groups_id") REFERENCES "public"."herd_groups"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "products_availability_idx" ON "products" USING btree ("availability");
  CREATE INDEX "products_featured_idx" ON "products" USING btree ("featured");
  CREATE INDEX "products_herd_group_idx" ON "products" USING btree ("herd_group_id");
  CREATE INDEX "_products_v_version_version_availability_idx" ON "_products_v" USING btree ("version_availability");
  CREATE INDEX "_products_v_version_version_featured_idx" ON "_products_v" USING btree ("version_featured");
  CREATE INDEX "_products_v_version_version_herd_group_idx" ON "_products_v" USING btree ("version_herd_group_id");
  CREATE INDEX "payload_locked_documents_rels_herd_groups_id_idx" ON "payload_locked_documents_rels" USING btree ("herd_groups_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "herd_groups" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "products_livestock_registration_certificates" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "products_livestock_videos" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_products_v_version_livestock_registration_certificates" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_products_v_version_livestock_videos" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "herd_groups" CASCADE;
  DROP TABLE "products_livestock_registration_certificates" CASCADE;
  DROP TABLE "products_livestock_videos" CASCADE;
  DROP TABLE "_products_v_version_livestock_registration_certificates" CASCADE;
  DROP TABLE "_products_v_version_livestock_videos" CASCADE;
  ALTER TABLE "products" DROP CONSTRAINT "products_herd_group_id_herd_groups_id_fk";
  
  ALTER TABLE "_products_v" DROP CONSTRAINT "_products_v_version_herd_group_id_herd_groups_id_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_herd_groups_fk";
  
  ALTER TABLE "orders" ALTER COLUMN "status" SET DATA TYPE text;
  ALTER TABLE "orders" ALTER COLUMN "status" SET DEFAULT 'pending'::text;
  DROP TYPE "public"."enum_orders_status";
  CREATE TYPE "public"."enum_orders_status" AS ENUM('pending', 'processing', 'completed', 'cancelled', 'refunded');
  ALTER TABLE "orders" ALTER COLUMN "status" SET DEFAULT 'pending'::"public"."enum_orders_status";
  ALTER TABLE "orders" ALTER COLUMN "status" SET DATA TYPE "public"."enum_orders_status" USING "status"::"public"."enum_orders_status";
  DROP INDEX "products_availability_idx";
  DROP INDEX "products_featured_idx";
  DROP INDEX "products_herd_group_idx";
  DROP INDEX "_products_v_version_version_availability_idx";
  DROP INDEX "_products_v_version_version_featured_idx";
  DROP INDEX "_products_v_version_version_herd_group_idx";
  DROP INDEX "payload_locked_documents_rels_herd_groups_id_idx";
  ALTER TABLE "variants" DROP COLUMN "head_count";
  ALTER TABLE "_variants_v" DROP COLUMN "version_head_count";
  ALTER TABLE "products" DROP COLUMN "livestock_sex";
  ALTER TABLE "products" DROP COLUMN "livestock_birth_date";
  ALTER TABLE "products" DROP COLUMN "livestock_weighed_at";
  ALTER TABLE "products" DROP COLUMN "livestock_sire";
  ALTER TABLE "products" DROP COLUMN "livestock_dam";
  ALTER TABLE "products" DROP COLUMN "livestock_pedigree";
  ALTER TABLE "products" DROP COLUMN "livestock_pregnancy_status";
  ALTER TABLE "products" DROP COLUMN "livestock_reproductive_evaluation";
  ALTER TABLE "products" DROP COLUMN "livestock_genetic_evaluation";
  ALTER TABLE "products" DROP COLUMN "livestock_training_achievements";
  ALTER TABLE "products" DROP COLUMN "availability";
  ALTER TABLE "products" DROP COLUMN "featured";
  ALTER TABLE "products" DROP COLUMN "negotiable_price";
  ALTER TABLE "products" DROP COLUMN "sold_at";
  ALTER TABLE "products" DROP COLUMN "herd_group_id";
  ALTER TABLE "products" DROP COLUMN "head_count";
  ALTER TABLE "_products_v" DROP COLUMN "version_livestock_sex";
  ALTER TABLE "_products_v" DROP COLUMN "version_livestock_birth_date";
  ALTER TABLE "_products_v" DROP COLUMN "version_livestock_weighed_at";
  ALTER TABLE "_products_v" DROP COLUMN "version_livestock_sire";
  ALTER TABLE "_products_v" DROP COLUMN "version_livestock_dam";
  ALTER TABLE "_products_v" DROP COLUMN "version_livestock_pedigree";
  ALTER TABLE "_products_v" DROP COLUMN "version_livestock_pregnancy_status";
  ALTER TABLE "_products_v" DROP COLUMN "version_livestock_reproductive_evaluation";
  ALTER TABLE "_products_v" DROP COLUMN "version_livestock_genetic_evaluation";
  ALTER TABLE "_products_v" DROP COLUMN "version_livestock_training_achievements";
  ALTER TABLE "_products_v" DROP COLUMN "version_availability";
  ALTER TABLE "_products_v" DROP COLUMN "version_featured";
  ALTER TABLE "_products_v" DROP COLUMN "version_negotiable_price";
  ALTER TABLE "_products_v" DROP COLUMN "version_sold_at";
  ALTER TABLE "_products_v" DROP COLUMN "version_herd_group_id";
  ALTER TABLE "_products_v" DROP COLUMN "version_head_count";
  ALTER TABLE "orders" DROP COLUMN "deposit_amount";
  ALTER TABLE "orders" DROP COLUMN "deposit_paid";
  ALTER TABLE "orders" DROP COLUMN "reservation_expires_at";
  ALTER TABLE "orders" DROP COLUMN "negotiated_amount";
  ALTER TABLE "orders" DROP COLUMN "freight_quote_amount";
  ALTER TABLE "orders" DROP COLUMN "freight_notes";
  ALTER TABLE "orders" DROP COLUMN "stock_deducted";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "herd_groups_id";
  DROP TYPE "public"."enum_products_livestock_sex";
  DROP TYPE "public"."enum_products_livestock_pregnancy_status";
  DROP TYPE "public"."enum_products_availability";
  DROP TYPE "public"."enum__products_v_version_livestock_sex";
  DROP TYPE "public"."enum__products_v_version_livestock_pregnancy_status";
  DROP TYPE "public"."enum__products_v_version_availability";`)
}
