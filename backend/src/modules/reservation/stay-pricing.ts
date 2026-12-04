// One place for "what the rooms of a booking come to", used by every change that re-prices a booking.
// Room charges keep the booking's original tax/adjustment ratio; extra charges are added on top, never scaled.
const DAY = 86_400_000;
const round = (value: number) => Math.round(value * 100) / 100;
export const nightsBetween = (from: Date, to: Date) => Math.ceil((to.getTime() - from.getTime()) / DAY);

// A cancelled room charges nothing, except what the hotel kept for a room cancelled on its own (removedAt).
export const stayCharge = (r: any) => r.status === 'Cancelled'
  ? (r.removedAt ? Number(r.earlyDeparturePenalty || 0) : 0)
  : Number(r.agreedPricePerNight) * nightsBetween(r.checkInDate, r.checkOutDate) + Number(r.earlyDeparturePenalty || 0) + Number(r.usedNightsAdjustment || 0);
export const chargeBase = (rooms: any[]) => rooms.reduce((sum, r) => sum + stayCharge(r), 0);
// The booking total without extra charges.
export const roomsTotal = (res: any) => round(Number(res.totalAmount) - Number(res.extrasTotal || 0));
export function priceScale(res: any) {
  const base = chargeBase(res.reservationRooms);
  if (base <= 0) throw new Error('This booking needs financial reconciliation before repricing.');
  return roomsTotal(res) / base;
}

type Change = { checkInDate?: Date; checkOutDate?: Date; agreedPricePerNight?: number; usedNightsAdjustment?: number };
// Applies changes to some stays and returns the revised rooms and total.
// penaltyPercent: share of the removed (unused) nights' charges the hotel keeps. Kept amounts are stored per
// room (earlyDeparturePenalty) and counted as charges, so a later repricing leaves them as they are.
export function repriceStays(res: any, changes: Map<number, Change>, penaltyPercent = 0) {
  const scale = priceScale(res);
  const pct = Math.min(100, Math.max(0, Number(penaltyPercent) || 0)) / 100;
  let kept = 0;
  const revised = res.reservationRooms.map((r: any) => {
    const change = changes.get(r.reservationRoomId);
    if (!change) return r;
    const next = { ...r, ...change };
    const removed = r.status === 'Cancelled' ? 0 : Math.max(0, nightsBetween(r.checkInDate, r.checkOutDate) - nightsBetween(next.checkInDate, next.checkOutDate));
    const roomKept = round(Number(r.agreedPricePerNight) * removed * pct);
    kept += roomKept;
    return { ...next, earlyDeparturePenalty: round(Number(r.earlyDeparturePenalty || 0) + roomKept) };
  });
  const totalAmount = round(chargeBase(revised) * scale + Number(res.extrasTotal || 0));
  return { revised, totalAmount, scale, credit: Math.max(0, round(Number(res.amountPaid) - totalAmount)), penaltyKept: round(kept * scale) };
}
