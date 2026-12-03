-- AlterTable
ALTER TABLE "reservations" ADD COLUMN "extrasTotal" DECIMAL(10,2) NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "reservation_charges" (
    "chargeId" SERIAL NOT NULL,
    "propertyId" INTEGER NOT NULL,
    "reservationId" TEXT NOT NULL,
    "roomNumber" VARCHAR(20),
    "description" VARCHAR(200) NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "reason" VARCHAR(500),
    "recordedBy" INTEGER,
    "recordedByName" VARCHAR(200) NOT NULL,
    "reversesChargeId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reservation_charges_pkey" PRIMARY KEY ("chargeId")
);

-- CreateIndex
CREATE UNIQUE INDEX "reservation_charges_reversesChargeId_key" ON "reservation_charges"("reversesChargeId");

-- CreateIndex
CREATE INDEX "reservation_charges_reservationId_idx" ON "reservation_charges"("reservationId");

-- CreateIndex
CREATE INDEX "reservation_charges_propertyId_createdAt_idx" ON "reservation_charges"("propertyId", "createdAt");

-- AddForeignKey
ALTER TABLE "reservation_charges" ADD CONSTRAINT "reservation_charges_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "properties"("propertyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservation_charges" ADD CONSTRAINT "reservation_charges_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "reservations"("reservationId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservation_charges" ADD CONSTRAINT "reservation_charges_recordedBy_fkey" FOREIGN KEY ("recordedBy") REFERENCES "users"("userId") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservation_charges" ADD CONSTRAINT "reservation_charges_reversesChargeId_fkey" FOREIGN KEY ("reversesChargeId") REFERENCES "reservation_charges"("chargeId") ON DELETE SET NULL ON UPDATE CASCADE;
