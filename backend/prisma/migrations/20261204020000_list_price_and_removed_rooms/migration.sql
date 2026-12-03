-- AlterTable
ALTER TABLE "reservation_rooms" ADD COLUMN     "listPricePerNight" DECIMAL(10,2),
ADD COLUMN     "removedAt" TIMESTAMP(3),
ADD COLUMN     "removedBy" INTEGER;
