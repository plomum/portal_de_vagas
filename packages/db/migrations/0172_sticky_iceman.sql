CREATE TABLE "runtime_leases" (
	"key" text PRIMARY KEY NOT NULL,
	"owner" uuid,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
