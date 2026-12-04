-- Manager AI assistant: its own switch, model and monthly spending limit (off until a Super Admin turns it on).
ALTER TABLE "ai_settings" ADD COLUMN "managerEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ai_settings" ADD COLUMN "managerModel" VARCHAR(120) NOT NULL DEFAULT '';
ALTER TABLE "ai_settings" ADD COLUMN "managerLimitUsd" DECIMAL(12,6) NOT NULL DEFAULT 0;
