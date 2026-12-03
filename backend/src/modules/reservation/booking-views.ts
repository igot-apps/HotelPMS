import { Prisma } from '../../../src/generated/prisma'; // this path also works from dist (the client is not copied there)
import { prisma } from '../../shared/utils/prisma';
import { hotelDate } from '../reports/daily-overview.service';
import { ONLINE_HOLD_MINUTES } from './online-hold.service';
import { checkoutDueAt, dateOnly } from './stay-timing';

// The Bookings list: which bookings each tab shows, in what order, and the filters on top.
// Read-only. Tabs are views over the existing booking and room statuses, never statuses of their own.

export const VIEWS = ['departing', 'arriving', 'staying', 'upcoming', 'inhouse', 'past', 'all'] as const;
export type BookingView = (typeof VIEWS)[number];
// What staff can filter by. "Expired" covers both stored values: NoShow (did not arrive) and Expired (online hold not paid).
const STATUSES: Record<string, Prisma.Sql> = {
  Pending: Prisma.sql`r.status = 'Pending'`, Confirmed: Prisma.sql`r.status = 'Confirmed'`, InHouse: Prisma.sql`r.status = 'InHouse'`,
  Completed: Prisma.sql`r.status = 'Completed'`, Cancelled: Prisma.sql`r.status = 'Cancelled'`,
  Expired: Prisma.sql`r.status IN ('Expired', 'NoShow')`, NoShow: Prisma.sql`r.status IN ('Expired', 'NoShow')`,
};
const DATE_TYPES = ['arriving', 'departing', 'staying'];
const SORTS = ['arrival', 'departure', 'booked'];
const BOOKED_BY = ['online', 'desk'];

export type BookingFilters = { view: BookingView; search: string; status?: string; dateType: string; from?: string; to?: string; bookedBy?: string; owing: boolean; sort?: string };

const day = (value: unknown, label: string) => {
  if (value === undefined || value === '') return undefined;
  const text = String(value).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || Number.isNaN(Date.parse(`${text}T00:00:00Z`)) || dateOnly(new Date(`${text}T00:00:00Z`)) !== text) throw new Error(`${label} is not a valid date.`);
  return text;
};
const choice = (value: unknown, allowed: readonly string[], label: string) => {
  if (value === undefined || value === '') return undefined;
  if (typeof value !== 'string' || !allowed.includes(value)) throw new Error(`Unknown ${label}.`);
  return value;
};

export function parseBookingFilters(query: any): BookingFilters {
  const from = day(query.fromDate, 'From date'), to = day(query.toDate, 'To date');
  if (from && to && from > to) throw new Error('From date must not be after the To date.');
  return {
    view: (choice(query.view, VIEWS, 'view') || 'all') as BookingView,
    search: typeof query.search === 'string' ? query.search.trim().slice(0, 100) : '',
    status: choice(query.status, Object.keys(STATUSES), 'status'),
    dateType: choice(query.dateType, DATE_TYPES, 'date type') || 'arriving', from, to,
    bookedBy: choice(query.bookedBy, BOOKED_BY, 'booking source'),
    owing: query.owing === '1' || query.owing === 'true',
    sort: choice(query.sort, SORTS, 'sort'),
  };
}

// Dates are stored as midnight UTC of the hotel's calendar day; compare as plain timestamps.
const at = (date: string) => Prisma.sql`${`${date}T00:00:00.000`}::timestamp`;
const nextDay = (date: string) => dateOnly(new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000));

const ACTIVE = Prisma.sql`r.status IN ('Confirmed', 'InHouse')`;
const room = (condition: Prisma.Sql) => Prisma.sql`EXISTS (SELECT 1 FROM reservation_rooms rr WHERE rr."reservationId" = r."reservationId" AND ${condition})`;

// Room statuses decide these, so a partly arrived or partly departed booking lands where work remains.
function viewCondition(view: BookingView, today: string): Prisma.Sql {
  const departing = room(Prisma.sql`rr.status = 'CheckedIn' AND rr."checkOutDate" < ${at(nextDay(today))}`);
  const arriving = room(Prisma.sql`rr.status = 'Reserved' AND rr."checkInDate" < ${at(nextDay(today))}`);
  const inHouse = room(Prisma.sql`rr.status = 'CheckedIn'`);
  switch (view) {
    case 'departing': return Prisma.sql`${ACTIVE} AND ${departing}`;
    case 'arriving': return Prisma.sql`${ACTIVE} AND ${arriving} AND NOT ${departing}`;
    case 'staying': return Prisma.sql`${ACTIVE} AND ${inHouse} AND NOT ${departing} AND NOT ${arriving}`;
    case 'inhouse': return Prisma.sql`${ACTIVE} AND ${inHouse}`;
    case 'upcoming': return Prisma.sql`${ACTIVE} AND NOT ${inHouse} AND NOT ${arriving} AND ${room(Prisma.sql`rr.status = 'Reserved'`)}`;
    case 'past': return Prisma.sql`r.status IN ('Completed', 'Cancelled', 'Expired', 'NoShow')`;
    default: return Prisma.sql`TRUE`;
  }
}

// When a closed booking ended: its checkout, its cancellation or expiry, or (unpaid online hold) when the hold ran out.
const ENDED_AT = Prisma.sql`CASE
  WHEN r.status = 'Completed' THEN COALESCE((SELECT MAX(rr."actualCheckOut") FROM reservation_rooms rr WHERE rr."reservationId" = r."reservationId"), r."checkOutDate")
  WHEN r.status = 'Expired' THEN COALESCE(r."cancellationDate", r."createdAt" + make_interval(mins => ${ONLINE_HOLD_MINUTES}::int))
  ELSE COALESCE(r."cancellationDate", LEAST(r."checkOutDate", r."updatedAt")) END`;

const roomDate = (column: Prisma.Sql, status: Prisma.Sql) => Prisma.sql`(SELECT MIN(rr.${column}) FROM reservation_rooms rr WHERE rr."reservationId" = r."reservationId" AND rr.status = ${status})`;
const CHECK_IN = Prisma.sql`"checkInDate"`, CHECK_OUT = Prisma.sql`"checkOutDate"`;

function orderBy(f: BookingFilters, view: BookingView): Prisma.Sql {
  // Live views read forward in time; Past, All and search read back from the latest.
  const forward = !['past', 'all'].includes(view);
  const direction = forward ? Prisma.sql`ASC` : Prisma.sql`DESC`;
  const main = f.sort === 'arrival' ? Prisma.sql`r."checkInDate" ${direction}`
    : f.sort === 'departure' ? Prisma.sql`r."checkOutDate" ${direction}`
    : f.sort === 'booked' ? Prisma.sql`r."createdAt" DESC`
    : view === 'arriving' || view === 'upcoming' ? Prisma.sql`${roomDate(CHECK_IN, Prisma.sql`'Reserved'`)} ASC`
    : forward ? Prisma.sql`${roomDate(CHECK_OUT, Prisma.sql`'CheckedIn'`)} ASC`
    : view === 'past' ? Prisma.sql`${ENDED_AT} DESC`
    : Prisma.sql`r."createdAt" DESC`;
  const exactFirst = f.search ? Prisma.sql`(UPPER(r."confirmationCode") = ${f.search.toUpperCase()}) DESC,` : Prisma.empty;
  // The ID keeps rows with equal dates in a fixed order, so none repeat or go missing between pages.
  return Prisma.sql`${exactFirst} ${main}, r."reservationId" ASC`;
}

function conditions(propertyId: number, f: BookingFilters, view: BookingView, today: string): Prisma.Sql {
  const all: Prisma.Sql[] = [Prisma.sql`r."propertyId" = ${propertyId}`, viewCondition(view, today)];
  if (f.status) all.push(STATUSES[f.status]);
  if (f.from || f.to) {
    const range = (column: Prisma.Sql) => Prisma.join([
      ...(f.from ? [Prisma.sql`${column} >= ${at(f.from)}`] : []), ...(f.to ? [Prisma.sql`${column} < ${at(nextDay(f.to))}`] : []),
    ], ' AND ');
    // Cancelled rooms only count while the whole booking is closed (then every room is).
    const counts = Prisma.sql`(rr.status <> 'Cancelled' OR r.status IN ('Cancelled', 'Expired'))`;
    if (f.dateType === 'departing') all.push(room(Prisma.sql`${counts} AND ${range(Prisma.sql`rr."checkOutDate"`)}`));
    // A night counts from check-in up to (not including) the departure day.
    else if (f.dateType === 'staying') all.push(room(Prisma.sql`${counts}
      ${f.to ? Prisma.sql`AND rr."checkInDate" < ${at(nextDay(f.to))}` : Prisma.empty}
      ${f.from ? Prisma.sql`AND rr."checkOutDate" >= ${at(nextDay(f.from))}` : Prisma.empty}`));
    else all.push(range(Prisma.sql`r."checkInDate"`));
  }
  // From the linked records, never the editable source label.
  const online = Prisma.sql`(r."platformGuestId" IS NOT NULL AND r."staffId" IS NULL)`;
  if (f.bookedBy === 'online') all.push(online);
  if (f.bookedBy === 'desk') all.push(Prisma.sql`NOT ${online} AND (r."propertyGuestId" IS NOT NULL OR r."staffId" IS NOT NULL)`);
  if (f.owing) all.push(Prisma.sql`r.status IN ('Confirmed', 'InHouse', 'Completed') AND COALESCE(r."totalAmount", 0) - COALESCE(r."amountPaid", 0) > 0.01`);
  if (f.search) {
    const like = `%${f.search.replace(/[\\%_]/g, '\\$&')}%`;
    all.push(Prisma.sql`(r."confirmationCode" ILIKE ${like} OR r."guestNameSnapshot" ILIKE ${like} OR r."guestPhoneSnapshot" ILIKE ${like} OR r."reservationId" ILIKE ${like}
      OR EXISTS (SELECT 1 FROM property_guests g WHERE g."guestId" = r."propertyGuestId" AND (g."fullName" ILIKE ${like} OR g.phone ILIKE ${like}))
      OR EXISTS (SELECT 1 FROM platform_guests g WHERE g."guestId" = r."platformGuestId" AND (g."fullName" ILIKE ${like} OR g.phone ILIKE ${like}))
      OR EXISTS (SELECT 1 FROM reservation_rooms rr LEFT JOIN rooms rm ON rm."roomId" = rr."roomId" WHERE rr."reservationId" = r."reservationId"
        AND (rm."roomNumber" ILIKE ${like} OR rr."roomNumberSnapshot" ILIKE ${like} OR rr."occupantName" ILIKE ${like})))`);
  }
  return Prisma.join(all, ' AND ');
}

async function hotelDay(propertyId: number, now: Date) {
  const property = await prisma.property.findUnique({ where: { propertyId }, select: { timezone: true, checkOutTime: true } });
  const timeZone = property?.timezone || 'Africa/Accra';
  return { today: hotelDate(now, timeZone), timeZone, checkOutTime: property?.checkOutTime };
}

// Only what a row shows. Payment, refund and correction amounts stay: the payment and refund badges use them.
const ROW = {
  reservationId: true, propertyId: true, confirmationCode: true, guestNameSnapshot: true, guestPhoneSnapshot: true, staffId: true, source: true,
  platformGuestId: true, propertyGuestId: true, checkInDate: true, checkOutDate: true, status: true, totalAmount: true, amountPaid: true,
  refundDue: true, refundStatus: true, cancellationDate: true, createdAt: true,
  propertyGuest: { select: { guestId: true, fullName: true, phone: true } },
  platformGuest: { select: { guestId: true, fullName: true, phone: true } },
  // Keep the room assignment order when room records are updated (for example, on check-in).
  reservationRooms: { orderBy: { reservationRoomId: 'asc' as const }, select: {
    reservationRoomId: true, status: true, checkInDate: true, checkOutDate: true, roomNumberSnapshot: true, occupantName: true, room: { select: { roomId: true, roomNumber: true } },
  } },
  payments: { select: { status: true, amount: true } },
  refunds: { select: { amount: true, isSimulated: true } },
  correctionRequests: { where: { action: 'refund', status: { in: ['Pending', 'Approved', 'Simulated'] } }, orderBy: { requestId: 'desc' as const }, select: { status: true, input: true } },
};

export const bookedBy = (r: { platformGuestId: number | null; propertyGuestId: number | null; staffId: number | null }) =>
  r.platformGuestId != null && r.staffId == null ? 'online' : r.propertyGuestId != null || r.staffId != null ? 'desk' : null;

export async function listBookings(propertyId: number, f: BookingFilters, page = 1, limit = 10, now = new Date()) {
  const { today, timeZone, checkOutTime } = await hotelDay(propertyId, now);
  // A search always looks through every booking, whichever tab is open.
  const view: BookingView = f.search ? 'all' : f.view;
  const where = conditions(propertyId, f, view, today);
  const [{ count }] = await prisma.$queryRaw<{ count: number }[]>`SELECT COUNT(*)::int AS count FROM reservations r WHERE ${where}`;
  // A page past the end (the list got shorter, or a typed number) shows the last page instead of nothing.
  const current = Math.min(page, Math.max(1, Math.ceil(count / limit)));
  const ids = count ? (await prisma.$queryRaw<{ reservationId: string }[]>`
    SELECT r."reservationId" FROM reservations r WHERE ${where} ORDER BY ${orderBy(f, view)} LIMIT ${limit} OFFSET ${(current - 1) * limit}`).map(row => row.reservationId) : [];
  const rows = ids.length ? await prisma.reservation.findMany({ where: { reservationId: { in: ids }, propertyId }, select: ROW }) : [];
  const byId = new Map(rows.map(row => [row.reservationId, row]));
  const reservations = ids.flatMap(id => {
    const row = byId.get(id);
    if (!row) return [];
    const active = row.status === 'Confirmed' || row.status === 'InHouse';
    return [{ ...row, bookedBy: bookedBy(row),
      lateArrival: active && row.reservationRooms.some(s => s.status === 'Reserved' && dateOnly(s.checkInDate) < today),
      overdueCheckout: active && row.reservationRooms.some(s => s.status === 'CheckedIn' && checkoutDueAt(s.checkOutDate, checkOutTime, timeZone) < now),
    }];
  });
  return { reservations, total: count, page: current, limit };
}

// Numbers on the tabs. Each booking counts once per view; the three Today groups never overlap.
export async function bookingViewCounts(propertyId: number, now = new Date()) {
  const { today } = await hotelDay(propertyId, now);
  const count = (view: BookingView) => Prisma.sql`(COUNT(*) FILTER (WHERE ${viewCondition(view, today)}))::int`;
  const [row] = await prisma.$queryRaw<any[]>`
    SELECT ${count('departing')} AS departing, ${count('arriving')} AS arriving, ${count('staying')} AS staying, ${count('upcoming')} AS upcoming, ${count('inhouse')} AS inhouse
    FROM reservations r WHERE r."propertyId" = ${propertyId} AND ${ACTIVE}`;
  return { date: today, ...row };
}
