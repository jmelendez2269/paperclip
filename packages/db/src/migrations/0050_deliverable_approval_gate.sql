ALTER TABLE "agents" ADD COLUMN "require_deliverable_approval" boolean NOT NULL DEFAULT false;--> statement-breakpoint
ALTER TABLE "companies" ADD COLUMN "default_require_deliverable_approval" boolean NOT NULL DEFAULT false;
