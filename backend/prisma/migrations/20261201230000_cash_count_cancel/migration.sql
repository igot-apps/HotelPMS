-- A wrong cash count is cancelled (kept on record), not deleted.
ALTER TABLE "cash_counts" ADD COLUMN "cancelledAt" TIMESTAMP(3), ADD COLUMN "cancelledBy" INTEGER;
ALTER TABLE "cash_counts" ADD CONSTRAINT "cash_counts_cancelledBy_fkey" FOREIGN KEY ("cancelledBy") REFERENCES "users"("userId") ON DELETE SET NULL ON UPDATE CASCADE;
