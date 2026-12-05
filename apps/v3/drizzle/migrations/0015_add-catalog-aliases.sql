CREATE TABLE "catalog_aliases" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"item_id" text NOT NULL,
	"alias_norm" text NOT NULL,
	"source" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "catalog_aliases" ADD CONSTRAINT "catalog_aliases_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_aliases" ADD CONSTRAINT "catalog_aliases_item_id_catalog_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."catalog_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "catalog_aliases_user_alias_idx" ON "catalog_aliases" USING btree ("user_id","alias_norm");--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "catalog_aliases" TO app_rw;
--> statement-breakpoint
ALTER TABLE "catalog_aliases" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "catalog_aliases" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "catalog_aliases_owner_only" ON "catalog_aliases" TO app_rw USING (user_id = current_setting('app.user_id', true)) WITH CHECK (user_id = current_setting('app.user_id', true));
--> statement-breakpoint
CREATE TRIGGER "catalog_aliases_write_changes" AFTER INSERT OR UPDATE OR DELETE ON "catalog_aliases" FOR EACH ROW EXECUTE FUNCTION record_write_change();
