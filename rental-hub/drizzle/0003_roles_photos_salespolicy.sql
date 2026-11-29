ALTER TABLE "attachments" ALTER COLUMN "storage_path" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "attachments" ADD COLUMN "storage" text DEFAULT 'disk' NOT NULL;--> statement-breakpoint
ALTER TABLE "attachments" ADD COLUMN "data" "bytea";--> statement-breakpoint
ALTER TABLE "attachments" ADD COLUMN "external_url" text;--> statement-breakpoint
ALTER TABLE "attachments" ADD COLUMN "drive_file_id" text;--> statement-breakpoint
ALTER TABLE "attachments" ADD COLUMN "sort_order" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "attachments" ADD COLUMN "caption" text;--> statement-breakpoint
ALTER TABLE "buildings" ADD COLUMN "sales_policy" jsonb;--> statement-breakpoint
ALTER TABLE "buildings" ADD COLUMN "photo_folder_url" text;--> statement-breakpoint
ALTER TABLE "rooms" ADD COLUMN "photo_folder_url" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "must_change_password" boolean DEFAULT false NOT NULL;