CREATE TABLE "campus_places" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"school" text NOT NULL,
	"campus" text NOT NULL,
	"canonical_name" text NOT NULL,
	"aliases" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"category" text NOT NULL,
	"parent_place_id" uuid,
	"address" text DEFAULT '' NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"help_allowed" boolean DEFAULT true NOT NULL,
	"meeting_allowed" boolean DEFAULT true NOT NULL,
	"source_type" text NOT NULL,
	"source_note" text DEFAULT '' NOT NULL,
	"verified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "campus_places_key_unique" UNIQUE("key"),
	CONSTRAINT "campus_places_sort_order_check" CHECK ("campus_places"."sort_order" >= 0),
	CONSTRAINT "campus_places_parent_not_self_check" CHECK ("campus_places"."parent_place_id" is null or "campus_places"."parent_place_id" <> "campus_places"."id")
);
--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN "campus_place_id" uuid;--> statement-breakpoint
ALTER TABLE "campus_places" ADD CONSTRAINT "campus_places_parent_fk" FOREIGN KEY ("parent_place_id") REFERENCES "public"."campus_places"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
INSERT INTO "campus_places" ("id", "key", "school", "campus", "canonical_name", "aliases", "category", "parent_place_id", "address", "enabled", "sort_order", "help_allowed", "meeting_allowed", "source_type", "source_note", "verified_at") VALUES
('ca000000-0000-4000-8000-000000000001', 'gdufs-baiyunshan', '广东外语外贸大学', '白云山校区', '白云山校区', '["北校区"]'::jsonb, 'campus', null, '广东省广州市白云区白云大道北2号', true, 10, true, true, 'official', '项目所有者已依据学校官方资料预核验', '2026-08-16T00:00:00+08:00')
ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
INSERT INTO "campus_places" ("id", "key", "school", "campus", "canonical_name", "aliases", "category", "parent_place_id", "enabled", "sort_order", "help_allowed", "meeting_allowed", "source_type", "source_note", "verified_at") VALUES
('ca000000-0000-4000-8000-000000000101', 'gdufs-bys-teaching-1', '广东外语外贸大学', '白云山校区', '第一教学楼', '[]'::jsonb, 'teaching_building', 'ca000000-0000-4000-8000-000000000001', true, 101, true, true, 'official', '项目所有者已依据学校官方资料预核验', '2026-08-16T00:00:00+08:00'),
('ca000000-0000-4000-8000-000000000102', 'gdufs-bys-teaching-2', '广东外语外贸大学', '白云山校区', '第二教学楼', '["二教"]'::jsonb, 'teaching_building', 'ca000000-0000-4000-8000-000000000001', true, 102, true, true, 'official', '正式名称和二教别名均已确认', '2026-08-16T00:00:00+08:00'),
('ca000000-0000-4000-8000-000000000103', 'gdufs-bys-teaching-3', '广东外语外贸大学', '白云山校区', '第三教学楼', '[]'::jsonb, 'teaching_building', 'ca000000-0000-4000-8000-000000000001', true, 103, true, true, 'official', '项目所有者已依据学校官方资料预核验', '2026-08-16T00:00:00+08:00'),
('ca000000-0000-4000-8000-000000000104', 'gdufs-bys-teaching-4', '广东外语外贸大学', '白云山校区', '第四教学楼', '[]'::jsonb, 'teaching_building', 'ca000000-0000-4000-8000-000000000001', true, 104, true, true, 'official', '项目所有者已依据学校官方资料预核验', '2026-08-16T00:00:00+08:00'),
('ca000000-0000-4000-8000-000000000105', 'gdufs-bys-teaching-5', '广东外语外贸大学', '白云山校区', '第五教学楼', '[]'::jsonb, 'teaching_building', 'ca000000-0000-4000-8000-000000000001', true, 105, true, true, 'official', '项目所有者已依据学校官方资料预核验', '2026-08-16T00:00:00+08:00'),
('ca000000-0000-4000-8000-000000000106', 'gdufs-bys-teaching-6', '广东外语外贸大学', '白云山校区', '第六教学楼', '["六教"]'::jsonb, 'teaching_building', 'ca000000-0000-4000-8000-000000000001', true, 106, true, true, 'official', '正式名称和六教别名均已确认', '2026-08-16T00:00:00+08:00'),
('ca000000-0000-4000-8000-000000000107', 'gdufs-bys-teaching-7', '广东外语外贸大学', '白云山校区', '第七教学楼', '[]'::jsonb, 'teaching_building', 'ca000000-0000-4000-8000-000000000001', true, 107, true, true, 'official', '项目所有者已依据学校官方资料预核验', '2026-08-16T00:00:00+08:00'),
('ca000000-0000-4000-8000-000000000108', 'gdufs-bys-teaching-8', '广东外语外贸大学', '白云山校区', '第八教学楼', '[]'::jsonb, 'teaching_building', 'ca000000-0000-4000-8000-000000000001', true, 108, true, true, 'official', '项目所有者已依据学校官方资料预核验', '2026-08-16T00:00:00+08:00'),
('ca000000-0000-4000-8000-000000000109', 'gdufs-bys-teaching-9', '广东外语外贸大学', '白云山校区', '第九教学楼', '[]'::jsonb, 'teaching_building', 'ca000000-0000-4000-8000-000000000001', true, 109, true, true, 'official', '项目所有者已依据学校官方资料预核验', '2026-08-16T00:00:00+08:00'),
('ca000000-0000-4000-8000-000000000110', 'gdufs-bys-research-building', '广东外语外贸大学', '白云山校区', '科研楼', '[]'::jsonb, 'teaching_building', 'ca000000-0000-4000-8000-000000000001', true, 110, true, true, 'official', '项目所有者已依据学校官方资料预核验', '2026-08-16T00:00:00+08:00'),
('ca000000-0000-4000-8000-000000000201', 'gdufs-bys-yunyayuan', '广东外语外贸大学', '白云山校区', '云雅园', '[]'::jsonb, 'dining', 'ca000000-0000-4000-8000-000000000001', true, 201, true, true, 'official', '当前学校官方资料使用的用餐地点名称', '2026-08-16T00:00:00+08:00'),
('ca000000-0000-4000-8000-000000000202', 'gdufs-bys-fangyayuan', '广东外语外贸大学', '白云山校区', '芳雅园', '[]'::jsonb, 'dining', 'ca000000-0000-4000-8000-000000000001', true, 202, true, true, 'official', '当前学校官方资料使用的用餐地点名称', '2026-08-16T00:00:00+08:00'),
('ca000000-0000-4000-8000-000000000203', 'gdufs-bys-qingyayuan', '广东外语外贸大学', '白云山校区', '清雅园', '[]'::jsonb, 'dining', 'ca000000-0000-4000-8000-000000000001', true, 203, true, true, 'official', '当前学校官方资料使用的用餐地点名称', '2026-08-16T00:00:00+08:00')
ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
CREATE UNIQUE INDEX "campus_places_campus_name_idx" ON "campus_places" USING btree ("campus",lower("canonical_name"));--> statement-breakpoint
CREATE INDEX "campus_places_enabled_sort_idx" ON "campus_places" USING btree ("enabled","campus","sort_order");--> statement-breakpoint
CREATE INDEX "campus_places_parent_sort_idx" ON "campus_places" USING btree ("parent_place_id","sort_order");--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_campus_place_id_campus_places_id_fk" FOREIGN KEY ("campus_place_id") REFERENCES "public"."campus_places"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "posts_campus_place_type_created_idx" ON "posts" USING btree ("campus_place_id","type","created_at");
