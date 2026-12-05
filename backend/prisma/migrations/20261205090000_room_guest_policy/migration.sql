-- Extra-guest policy per room type, and the number of guests per booked room.
ALTER TABLE "room_types" ADD COLUMN "includedGuests" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "room_types" ADD COLUMN "extraGuestFee" DECIMAL(10,2) NOT NULL DEFAULT 0;
ALTER TABLE "reservation_rooms" ADD COLUMN "guestCount" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "reservation_rooms" ADD COLUMN "extraGuests" JSONB;
