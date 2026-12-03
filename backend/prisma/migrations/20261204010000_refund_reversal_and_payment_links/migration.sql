-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "replacesPaymentId" INTEGER;

-- AlterTable
ALTER TABLE "refunds" ADD COLUMN     "reversesRefundId" INTEGER;

-- CreateIndex
CREATE UNIQUE INDEX "payments_replacesPaymentId_key" ON "payments"("replacesPaymentId");

-- CreateIndex
CREATE UNIQUE INDEX "refunds_reversesRefundId_key" ON "refunds"("reversesRefundId");

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_replacesPaymentId_fkey" FOREIGN KEY ("replacesPaymentId") REFERENCES "payments"("paymentId") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_reversesRefundId_fkey" FOREIGN KEY ("reversesRefundId") REFERENCES "refunds"("refundId") ON DELETE SET NULL ON UPDATE CASCADE;
