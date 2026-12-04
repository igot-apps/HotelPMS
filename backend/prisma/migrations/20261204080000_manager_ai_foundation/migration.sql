-- Manager AI, phase 0: data foundation. Additive only: nothing is dropped or deleted.

-- 1. The booking as first created. Never updated afterwards; null on bookings made before this column.
ALTER TABLE "reservations" ADD COLUMN "originalTerms" JSONB;

-- 2. Receipts printed from the staff app, with the figures exactly as printed.
CREATE TABLE "receipt_prints" (
    "receiptPrintId" SERIAL NOT NULL,
    "propertyId" INTEGER NOT NULL,
    "reservationId" TEXT NOT NULL,
    "copyNumber" INTEGER NOT NULL,
    "format" VARCHAR(20) NOT NULL,
    "printedBy" INTEGER,
    "printedByName" VARCHAR(200) NOT NULL,
    "printedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" VARCHAR(20) NOT NULL,
    "totalAmount" DECIMAL(10,2) NOT NULL,
    "amountPaid" DECIMAL(10,2) NOT NULL,
    "balanceDue" DECIMAL(10,2) NOT NULL,
    "snapshot" JSONB NOT NULL,
    CONSTRAINT "receipt_prints_pkey" PRIMARY KEY ("receiptPrintId")
);
CREATE UNIQUE INDEX "receipt_prints_reservationId_copyNumber_key" ON "receipt_prints"("reservationId", "copyNumber");
CREATE INDEX "receipt_prints_propertyId_printedAt_idx" ON "receipt_prints"("propertyId", "printedAt");
ALTER TABLE "receipt_prints" ADD CONSTRAINT "receipt_prints_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "reservations"("reservationId") ON DELETE CASCADE ON UPDATE CASCADE;

-- 3. Audit rows linked to their booking by an indexed column.
ALTER TABLE "audit_logs" ADD COLUMN "reservationId" VARCHAR(64);

-- Where older code put the booking id inside the audit JSON (the same places the activity log reads).
CREATE OR REPLACE FUNCTION audit_reservation_id(new_data JSONB, old_data JSONB) RETURNS TEXT AS $$
DECLARE candidate TEXT;
BEGIN
  candidate := COALESCE(
    new_data ->> 'reservationId',
    new_data -> 'value' ->> 'reservationId',
    new_data -> 'value' -> 'reservation' ->> 'reservationId',
    new_data -> 'value' -> 'result' ->> 'reservationId',
    old_data ->> 'reservationId',
    old_data -> 'value' ->> 'reservationId'
  );
  -- Only a well-formed booking id (UUID); anything else is left empty rather than guessed.
  IF candidate ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN RETURN candidate; END IF;
  RETURN NULL;
EXCEPTION WHEN others THEN RETURN NULL; -- a JSON value that is not an object never blocks an audit write
END $$ LANGUAGE plpgsql IMMUTABLE;

-- Existing rows: fill the column from the JSON.
UPDATE "audit_logs" SET "reservationId" = audit_reservation_id("newData", "oldData")
WHERE "reservationId" IS NULL AND ("newData" IS NOT NULL OR "oldData" IS NOT NULL);

-- New rows: every audit write fills it automatically, whichever code path writes the row.
CREATE OR REPLACE FUNCTION audit_logs_fill_reservation_id() RETURNS TRIGGER AS $$
BEGIN
  IF NEW."reservationId" IS NULL THEN
    NEW."reservationId" := audit_reservation_id(NEW."newData", NEW."oldData");
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS audit_logs_fill_reservation_id ON "audit_logs";
CREATE TRIGGER audit_logs_fill_reservation_id BEFORE INSERT ON "audit_logs"
FOR EACH ROW EXECUTE FUNCTION audit_logs_fill_reservation_id();

CREATE INDEX "audit_logs_reservationId_createdAt_idx" ON "audit_logs"("reservationId", "createdAt");
