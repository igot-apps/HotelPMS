-- Indexes for the Bookings list (always read for one hotel). Additive only.
CREATE INDEX IF NOT EXISTS "reservations_propertyId_checkInDate_idx" ON "reservations"("propertyId", "checkInDate");
CREATE INDEX IF NOT EXISTS "reservations_propertyId_checkOutDate_idx" ON "reservations"("propertyId", "checkOutDate");
CREATE INDEX IF NOT EXISTS "reservations_propertyId_status_idx" ON "reservations"("propertyId", "status");
CREATE INDEX IF NOT EXISTS "reservations_propertyId_createdAt_idx" ON "reservations"("propertyId", "createdAt");
