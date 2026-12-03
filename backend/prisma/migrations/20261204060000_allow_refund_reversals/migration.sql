-- A refund is positive; only a linked reversal may be negative. Replaces the older "amount > 0" rule.
ALTER TABLE "refunds" DROP CONSTRAINT IF EXISTS "refunds_amount_check";
ALTER TABLE "refunds" DROP CONSTRAINT "refunds_reversesRefundId_fkey";
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_reversesRefundId_fkey" FOREIGN KEY ("reversesRefundId") REFERENCES "refunds"("refundId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_amount_check" CHECK (("amount" > 0 AND "reversesRefundId" IS NULL) OR ("amount" < 0 AND "reversesRefundId" IS NOT NULL));
