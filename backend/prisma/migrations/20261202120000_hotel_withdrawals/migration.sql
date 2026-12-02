CREATE TABLE "hotel_wallet_entries" (
  "entryId" SERIAL NOT NULL,
  "propertyId" INTEGER NOT NULL,
  "mode" VARCHAR(10) NOT NULL,
  "type" VARCHAR(30) NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL,
  "reference" VARCHAR(200) NOT NULL,
  "note" TEXT,
  "createdBy" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "hotel_wallet_entries_pkey" PRIMARY KEY ("entryId")
);
CREATE UNIQUE INDEX "hotel_wallet_entries_type_reference_key" ON "hotel_wallet_entries"("type", "reference");
CREATE INDEX "hotel_wallet_entries_propertyId_mode_createdAt_idx" ON "hotel_wallet_entries"("propertyId", "mode", "createdAt");

CREATE TABLE "hotel_payout_accounts" (
  "propertyId" INTEGER NOT NULL,
  "channel" VARCHAR(10) NOT NULL,
  "receiver" VARCHAR(20) NOT NULL,
  "holderName" VARCHAR(200) NOT NULL,
  "usableFrom" TIMESTAMP(3) NOT NULL,
  "updatedBy" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "hotel_payout_accounts_pkey" PRIMARY KEY ("propertyId")
);

CREATE TABLE "hotel_withdrawals" (
  "withdrawalId" SERIAL NOT NULL,
  "propertyId" INTEGER NOT NULL,
  "mode" VARCHAR(10) NOT NULL,
  "reference" VARCHAR(100) NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL,
  "feeReserved" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "feeCharged" DECIMAL(12,2),
  "channel" VARCHAR(10) NOT NULL,
  "receiver" VARCHAR(20) NOT NULL,
  "holderName" VARCHAR(200) NOT NULL,
  "status" VARCHAR(20) NOT NULL DEFAULT 'Pending',
  "activeKey" VARCHAR(60),
  "providerCode" VARCHAR(30),
  "providerTxId" VARCHAR(100),
  "requestedBy" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "completedAt" TIMESTAMP(3),
  CONSTRAINT "hotel_withdrawals_pkey" PRIMARY KEY ("withdrawalId")
);
CREATE UNIQUE INDEX "hotel_withdrawals_reference_key" ON "hotel_withdrawals"("reference");
CREATE UNIQUE INDEX "hotel_withdrawals_activeKey_key" ON "hotel_withdrawals"("activeKey");
CREATE INDEX "hotel_withdrawals_propertyId_mode_createdAt_idx" ON "hotel_withdrawals"("propertyId", "mode", "createdAt");
CREATE INDEX "hotel_withdrawals_status_idx" ON "hotel_withdrawals"("status");

CREATE TABLE "payout_settings" (
  "id" INTEGER NOT NULL DEFAULT 1,
  "paused" BOOLEAN NOT NULL DEFAULT true,
  "updatedBy" INTEGER,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "payout_settings_pkey" PRIMARY KEY ("id")
);
