CREATE TABLE "ai_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "salesEnabled" BOOLEAN NOT NULL DEFAULT false,
    "hotelEnabled" BOOLEAN NOT NULL DEFAULT false,
    "salesModel" VARCHAR(120) NOT NULL DEFAULT '',
    "hotelModel" VARCHAR(120) NOT NULL DEFAULT '',
    "monthlyLimitUsd" DECIMAL(12,6) NOT NULL DEFAULT 0,
    "salesLimitUsd" DECIMAL(12,6) NOT NULL DEFAULT 0,
    "hotelLimitUsd" DECIMAL(12,6) NOT NULL DEFAULT 0,
    "propertyLimitUsd" DECIMAL(12,6) NOT NULL DEFAULT 0,
    "enabledPropertyIds" JSONB NOT NULL DEFAULT '[]',
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ai_settings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ai_usage" (
    "id" BIGSERIAL NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "kind" VARCHAR(12) NOT NULL,
    "propertyId" INTEGER,
    "model" VARCHAR(120) NOT NULL,
    "costUsd" DECIMAL(12,8) NOT NULL DEFAULT 0,
    "status" VARCHAR(12) NOT NULL DEFAULT 'Pending',
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "generationId" VARCHAR(120),
    CONSTRAINT "ai_usage_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ai_usage_createdAt_kind_idx" ON "ai_usage"("createdAt", "kind");
CREATE INDEX "ai_usage_propertyId_createdAt_idx" ON "ai_usage"("propertyId", "createdAt");
