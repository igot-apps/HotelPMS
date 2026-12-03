-- CreateTable
CREATE TABLE "cash_movements" (
    "cashMovementId" SERIAL NOT NULL,
    "propertyId" INTEGER NOT NULL,
    "staffUserId" INTEGER,
    "staffName" VARCHAR(200) NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "reason" VARCHAR(300) NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "recordedBy" INTEGER,
    "recordedByName" VARCHAR(200) NOT NULL,
    "reversesMovementId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cash_movements_pkey" PRIMARY KEY ("cashMovementId")
);

-- CreateTable
CREATE TABLE "shift_notes" (
    "shiftNoteId" SERIAL NOT NULL,
    "propertyId" INTEGER NOT NULL,
    "note" VARCHAR(1000) NOT NULL,
    "createdBy" INTEGER,
    "createdByName" VARCHAR(200) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acknowledgedBy" INTEGER,
    "acknowledgedByName" VARCHAR(200),
    "acknowledgedAt" TIMESTAMP(3),

    CONSTRAINT "shift_notes_pkey" PRIMARY KEY ("shiftNoteId")
);

-- CreateIndex
CREATE UNIQUE INDEX "cash_movements_reversesMovementId_key" ON "cash_movements"("reversesMovementId");

-- CreateIndex
CREATE INDEX "cash_movements_propertyId_occurredAt_idx" ON "cash_movements"("propertyId", "occurredAt");

-- CreateIndex
CREATE INDEX "shift_notes_propertyId_createdAt_idx" ON "shift_notes"("propertyId", "createdAt");

-- AddForeignKey
ALTER TABLE "cash_movements" ADD CONSTRAINT "cash_movements_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "properties"("propertyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_movements" ADD CONSTRAINT "cash_movements_staffUserId_fkey" FOREIGN KEY ("staffUserId") REFERENCES "users"("userId") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_movements" ADD CONSTRAINT "cash_movements_recordedBy_fkey" FOREIGN KEY ("recordedBy") REFERENCES "users"("userId") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_movements" ADD CONSTRAINT "cash_movements_reversesMovementId_fkey" FOREIGN KEY ("reversesMovementId") REFERENCES "cash_movements"("cashMovementId") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_notes" ADD CONSTRAINT "shift_notes_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "properties"("propertyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_notes" ADD CONSTRAINT "shift_notes_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users"("userId") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_notes" ADD CONSTRAINT "shift_notes_acknowledgedBy_fkey" FOREIGN KEY ("acknowledgedBy") REFERENCES "users"("userId") ON DELETE SET NULL ON UPDATE CASCADE;
