import { prisma } from '../../shared/utils/prisma';
import { hotelDate } from '../reports/daily-overview.service';

/** Hotel-local "HH:mm" for a moment. */
export function hotelTime(now: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const get = (type: string) => parts.find(p => p.type === type)?.value || '00';
  return `${get('hour')}:${get('minute')}`;
}

/** Which arrivals the desk should be reminded about: overdue ones always; today's once the hotel's check-in time has passed. */
export function shouldRemind(checkInDate: string, today: string, nowTime: string, checkInTime: string) {
  if (checkInDate < today) return true;
  return checkInDate === today && nowTime >= checkInTime;
}

/**
 * Rooms booked to arrive today or earlier that are still not checked in, for the header reminder.
 * Read-only; always scoped to the staff member's own hotel.
 */
export async function getArrivalsDue(propertyId: number, now = new Date()) {
  const property = await prisma.property.findUnique({ where: { propertyId }, select: { timezone: true, checkInTime: true } });
  if (!property) throw Object.assign(new Error('Hotel not found.'), { statusCode: 404 });
  const timeZone = property.timezone || 'Africa/Accra';
  const checkInTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(property.checkInTime || '') ? property.checkInTime : '14:00';
  const today = hotelDate(now, timeZone);
  const nowTime = hotelTime(now, timeZone);
  const tomorrow = new Date(`${today}T00:00:00Z`);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);

  const stays = await prisma.reservationRoom.findMany({
    where: { status: 'Reserved', checkInDate: { lt: tomorrow }, reservation: { propertyId, status: { in: ['Confirmed', 'InHouse'] } } },
    select: {
      reservationRoomId: true, checkInDate: true, roomNumberSnapshot: true, room: { select: { roomNumber: true } },
      reservation: { select: { reservationId: true, confirmationCode: true, guestNameSnapshot: true, platformGuest: { select: { fullName: true } }, propertyGuest: { select: { fullName: true } } } },
    },
    orderBy: [{ checkInDate: 'asc' }, { reservationRoomId: 'asc' }],
    take: 200,
  });

  const bookings = new Map<string, any>();
  let rooms = 0;
  for (const stay of stays) {
    const date = stay.checkInDate.toISOString().slice(0, 10);
    if (!shouldRemind(date, today, nowTime, checkInTime)) continue;
    const res = stay.reservation;
    const row = bookings.get(res.reservationId) || {
      reservationId: res.reservationId, confirmationCode: res.confirmationCode,
      guestName: res.guestNameSnapshot || res.platformGuest?.fullName || res.propertyGuest?.fullName || 'Guest',
      overdue: false, rooms: [],
    };
    row.overdue ||= date < today;
    row.rooms.push({ reservationRoomId: stay.reservationRoomId, roomNumber: stay.room?.roomNumber || stay.roomNumberSnapshot || null, checkInDate: date, overdue: date < today });
    bookings.set(res.reservationId, row);
    rooms += 1;
  }
  const list = [...bookings.values()].sort((a, b) => Number(b.overdue) - Number(a.overdue));
  return { today, checkInTime, count: list.length, rooms, overdue: list.filter(b => b.overdue).length, bookings: list };
}
