import { hotelToday } from './period.js';

// Stay progress in hotel nights. Display only: never used for charges, dates or check-in/out rules.
// Scheduled dates are hotel calendar days stored as midnight UTC, and `today` is the hotel's calendar day
// (YYYY-MM-DD, or null when hotel time is unknown). The departure day is never a night.
export const dayOf = (value) => (value instanceof Date ? value.toISOString() : String(value ?? '')).slice(0, 10);
const isDay = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`));

// Nights from one hotel day to another; negative when `to` is earlier, null when a date is missing.
export function nightsBetween(from, to) {
  const [a, b] = [dayOf(from), dayOf(to)];
  if (!isDay(a) || !isDay(b)) return null;
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
}

export const nightsText = (count) => `${count} night${count === 1 ? '' : 's'}`;
const daysText = (count) => `${count} day${count === 1 ? '' : 's'}`;
export const shortDay = (value) => new Date(`${dayOf(value)}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

// The hotel's calendar day of an actual moment (check-in or checkout).
const hotelDayOf = (moment, timeZone) => {
  const date = moment ? new Date(moment) : null;
  return date && timeZone && Number.isFinite(date.getTime()) ? hotelToday(timeZone, date) : null;
};

const CLOSED = ['Cancelled', 'Expired', 'NoShow'];

// Progress of one room's stay. `consumed` follows the server's nightsUsed: scheduled arrival to hotel today,
// never more than the nights booked. It is null whenever it doesn't apply or hotel time is unknown.
export function stayProgress(stay, { today = null, timeZone, bookingStatus } = {}) {
  const booked = nightsBetween(stay?.checkInDate, stay?.checkOutDate);
  if (booked === null || booked < 1) return null;
  const base = { state: 'booked', booked, consumed: null, remaining: null, tonight: null, overstayDays: 0, lateNights: 0, arrivedDay: null, actualNights: null, originalBooked: null };
  if (stay.originalCheckInDate) {
    const original = nightsBetween(stay.originalCheckInDate, stay.originalCheckOutDate || stay.checkOutDate);
    if (original > 0 && original !== booked) base.originalBooked = original;
  }
  if (CLOSED.includes(stay.status) || CLOSED.includes(bookingStatus)) return { ...base, state: 'closed' };

  const arrivedDay = hotelDayOf(stay.actualCheckIn, timeZone);
  const late = arrivedDay ? Math.max(0, nightsBetween(stay.checkInDate, arrivedDay)) : 0;
  const arrival = { arrivedDay, lateNights: late };
  if (stay.status === 'CheckedOut') {
    const leftDay = hotelDayOf(stay.actualCheckOut, timeZone);
    const actual = arrivedDay && leftDay ? nightsBetween(arrivedDay, leftDay) : null;
    return { ...base, ...arrival, state: 'left', actualNights: actual === null ? null : Math.max(0, actual) };
  }
  if (stay.status !== 'CheckedIn' || !isDay(dayOf(today))) return { ...base, ...arrival };

  const elapsed = nightsBetween(stay.checkInDate, today);
  const consumed = Math.min(Math.max(0, elapsed), booked);
  const remaining = booked - consumed;
  return {
    ...base, ...arrival, state: elapsed > booked ? 'overstayed' : remaining === 0 ? 'leavesToday' : 'inHouse',
    consumed, remaining, tonight: remaining > 0 ? consumed + 1 : null, overstayDays: Math.max(0, elapsed - booked),
  };
}

// "9 nights left" / "Leaves today" / "Overstayed by 1 day" for a guest in house; null otherwise.
export function leavingText(progress) {
  if (!progress || progress.consumed === null) return null;
  if (progress.state === 'overstayed') return `Overstayed by ${daysText(progress.overstayDays)}`;
  return progress.remaining === 0 ? 'Leaves today' : `${nightsText(progress.remaining)} left`;
}

// Actual stay after checkout, kept apart from what was booked.
export function actualText({ actualNights, booked }) {
  if (actualNights === null) return `${nightsText(booked)} booked`;
  if (actualNights === 0) return `Left the same day · ${nightsText(booked)} booked`;
  if (actualNights === booked) return `Stayed all ${booked === 1 ? '1 booked night' : `${booked} booked nights`}`;
  return actualNights < booked ? `Stayed ${actualNights} of ${booked} booked nights` : `Stayed ${nightsText(actualNights)} · ${booked} booked`;
}

// One line for small spaces: "5 of 14 nights used · 9 left".
export function compactText(progress) {
  if (!progress) return '';
  if (progress.state === 'left') return actualText(progress);
  if (progress.consumed === null) return `${nightsText(progress.booked)} booked`;
  const used = `${progress.consumed} of ${nightsText(progress.booked)} used`;
  return progress.state === 'inHouse' ? `${used} · ${progress.remaining} left` : `${used} · ${leavingText(progress).toLowerCase()}`;
}

// Total nights for a whole booking: one number only when every open or completed room has the same length.
export function bookingNightsText(rooms = []) {
  const open = rooms.filter((room) => !CLOSED.includes(room.status));
  const nights = (open.length ? open : rooms).map((room) => nightsBetween(room.checkInDate, room.checkOutDate)).filter((count) => count > 0);
  if (!nights.length) return '';
  const [min, max] = [Math.min(...nights), Math.max(...nights)];
  return min === max ? nightsText(max) : `${min}–${max} nights, varies by room`;
}

// A booking in the list: nights left only when every room is in house on the same dates, otherwise the next departure.
export function bookingLeavingText(res, today) {
  if (!res || CLOSED.includes(res.status) || !isDay(dayOf(today))) return null;
  const rooms = (res.reservationRooms || []).filter((room) => !CLOSED.includes(room.status));
  const inHouse = rooms.filter((room) => room.status === 'CheckedIn');
  if (!inHouse.length) return null;
  const same = inHouse.length === rooms.length && rooms.every((room) => dayOf(room.checkInDate) === dayOf(rooms[0].checkInDate) && dayOf(room.checkOutDate) === dayOf(rooms[0].checkOutDate));
  if (same) return leavingText(stayProgress(inHouse[0], { today, bookingStatus: res.status }));
  const overdue = inHouse.filter((room) => dayOf(room.checkOutDate) < today).length;
  if (overdue) return `${overdue} room${overdue === 1 ? '' : 's'} overstayed`;
  const next = inHouse.map((room) => dayOf(room.checkOutDate)).sort()[0];
  return next === today ? 'Next departure today' : `Next departure ${new Date(`${next}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}`; // same date style as the list
}
