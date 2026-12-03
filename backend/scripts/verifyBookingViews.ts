// End-to-end check of the Bookings list (tabs, filters, sorting, search), against the LOCAL database only.
// Creates two throwaway fixture hotels and deletes them afterwards. With --bulk it also times 10,000 bookings.
import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import express from 'express';
import request from 'supertest';
import { prisma } from '../src/shared/utils/prisma';
import { generateAccessToken } from '../src/shared/utils/jwt';
import reservationRoutes from '../src/modules/reservation/reservation.routes';
import { bookingViewCounts, listBookings, parseBookingFilters } from '../src/modules/reservation/booking-views';
import { getDashboardGlance } from '../src/modules/dashboard/glance.service';

async function main() {
  assert(['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL!).hostname), 'Local database only.');
  const code = 'bv-' + randomUUID().slice(0, 8);
  const hotelData = (c: string, timezone = 'Africa/Accra') => ({ propertyCode: c, propertyName: 'Views fixture', businessName: 'Test', country: 'Ghana', propertyType: 'Hotel', timezone, checkInTime: '14:00', checkOutTime: '11:00', subscriptionStatus: 'Active', subscriptionEndsAt: new Date(Date.now() + 9e9) });
  const hotel = await prisma.property.create({ data: hotelData(code) });
  const other = await prisma.property.create({ data: hotelData(`${code}-x`, 'Pacific/Auckland') });
  let platform: any;
  try {
    const now = new Date('2026-12-03T13:00:00Z'); // 13:00, after the 11:00 checkout time
    const day = (n: number) => new Date(Date.parse('2026-12-03T00:00:00Z') + n * 86400000);
    const role = await prisma.role.findUniqueOrThrow({ where: { roleName: 'Manager' } });
    const user = (c: string, propertyId: number) => prisma.user.create({ data: { propertyId, username: c, fullName: 'Ama Desk', roleId: role.roleId, passwordHash: 'no-login' } });
    const desk = await user(`${code}-m`, hotel.propertyId);
    const guest = await prisma.propertyGuest.create({ data: { propertyId: hotel.propertyId, fullName: 'Local Kojo', phone: '0240000001' } as any });
    platform = await prisma.platformGuest.create({ data: { fullName: 'Online Efua', email: `${code}@example.test`, phone: `9${Date.now()}`.slice(0, 13) } as any });
    const type = await prisma.roomType.create({ data: { propertyId: hotel.propertyId, typeName: 'Standard', basePrice: 100 } });
    const rooms: any[] = [];
    for (let i = 0; i < 4; i++) rooms.push(await prisma.room.create({ data: { propertyId: hotel.propertyId, roomTypeId: type.roomTypeId, roomNumber: `V${i}` } }));
    const all: any = {};
    let made = 0;
    const book = async (name: string, status: any, stays: [string, number, number, any?][], extra: any = {}) => {
      all[name] = await prisma.reservation.create({ data: {
        propertyId: hotel.propertyId, confirmationCode: `${code}-${name}`, guestNameSnapshot: `Guest ${name}`, guestPhoneSnapshot: '0200000000', source: 'Walk-in', totalAmount: 100, amountPaid: 100, status, staffId: desk.userId, propertyGuestId: guest.guestId,
        createdAt: new Date(now.getTime() - 86400000 + made++ * 1000),
        checkInDate: day(Math.min(...stays.map(s => s[1]))), checkOutDate: day(Math.max(...stays.map(s => s[2]))),
        reservationRooms: { create: stays.map(([st, from, to, more], i) => ({ roomId: rooms[i].roomId, roomTypeId: type.roomTypeId, roomNumberSnapshot: `V${i}`, checkInDate: day(from), checkOutDate: day(to), agreedPricePerNight: 100, status: st, ...more })) }, ...extra,
      } });
      return all[name];
    };
    await book('dueout', 'InHouse', [['CheckedIn', -2, 0]]);
    await book('overdue', 'InHouse', [['CheckedIn', -5, -1]], { amountPaid: 40 });
    await book('arrive', 'Confirmed', [['Reserved', 0, 2]]);
    await book('late', 'Confirmed', [['Reserved', -1, 1]]);
    await book('stay', 'InHouse', [['CheckedIn', -1, 3]]);
    await book('staysoon', 'InHouse', [['CheckedIn', -1, 1]]);
    await book('tomorrow', 'Confirmed', [['Reserved', 1, 2]]);
    await book('faraway', 'Confirmed', [['Reserved', 40, 45]]);
    // Multi-room, every mix.
    await book('m-out-arr', 'InHouse', [['CheckedIn', -2, 0], ['Reserved', -1, 2]]);          // one leaving, one arriving -> Departing
    await book('m-in-arr', 'InHouse', [['CheckedIn', -1, 2], ['Reserved', -1, 2]]);           // one in, one still to arrive -> Arriving
    await book('m-part-out', 'InHouse', [['CheckedOut', -3, -1], ['CheckedIn', -3, 2], ['Cancelled', -3, 0], ['NoShow', -3, -1]]); // only the live room counts -> In house
    await book('m-out-resv', 'Confirmed', [['CheckedOut', -2, -1, { actualCheckOut: day(-1) }], ['Reserved', 2, 4]]); // rest arrives later -> Upcoming
    await book('m-done', 'Completed', [['CheckedOut', -4, -2, { actualCheckOut: day(-3) }], ['NoShow', -4, -2]]);
    // Past, and an unpaid hold.
    await book('done', 'Completed', [['CheckedOut', -3, -1, { actualCheckOut: new Date(day(-1).getTime() + 36e5) }]]);
    await book('cancelfuture', 'Cancelled', [['Cancelled', 300, 303]], { cancellationDate: day(-10) });
    await book('noshow', 'NoShow', [['NoShow', -2, 0]], { cancellationDate: day(0) });
    await book('hold', 'Expired', [['Cancelled', 5, 6]], { staffId: null, propertyGuestId: null, platformGuestId: platform.guestId, source: 'Website', createdAt: day(-20), amountPaid: 0 });
    await book('pending', 'Pending', [['Reserved', 0, 1]], { staffId: null, propertyGuestId: null, platformGuestId: platform.guestId, source: 'Walk-in', amountPaid: 0 });
    await book('orphan', 'Completed', [['CheckedOut', -30, -29, { actualCheckOut: day(-29) }]], { staffId: null, propertyGuestId: null });

    const list = async (query: any, page = 1, limit = 100, at = now) => listBookings(hotel.propertyId, parseBookingFilters(query), page, limit, at);
    const names = async (query: any, page = 1, limit = 100) => (await list(query, page, limit)).reservations.map(r => r.confirmationCode.slice(code.length + 1));
    const same = async (query: any, expected: string[], label: string) => { assert.deepEqual(await names(query), expected, label); console.log('ok:', label); };
    const has = async (query: any, expected: string[], label: string) => { assert.deepEqual((await names(query)).sort(), [...expected].sort(), label); console.log('ok:', label); };

    const departing = await names({ view: 'departing' });
    assert.equal(departing[0], 'overdue'); assert.deepEqual([...departing].sort(), ['dueout', 'm-out-arr', 'overdue']);
    console.log('ok: Departing: overdue first');
    const arriving = await names({ view: 'arriving' });
    assert.deepEqual([...arriving].sort(), ['arrive', 'late', 'm-in-arr']); assert.equal(arriving[2], 'arrive');
    console.log('ok: Arriving: late first; unpaid hold not included');
    await same({ view: 'staying' }, ['staysoon', 'm-part-out', 'stay'], 'Today in house: soonest checkout; each booking in one group');
    await same({ view: 'upcoming' }, ['tomorrow', 'm-out-resv', 'faraway'], 'Upcoming: soonest arrival');
    await has({ view: 'inhouse' }, ['overdue', 'dueout', 'm-out-arr', 'm-in-arr', 'm-part-out', 'stay', 'staysoon'], 'In house: any checked-in room');
    await same({ view: 'past' }, ['noshow', 'done', 'm-done', 'cancelfuture', 'hold', 'orphan'], 'Past: by when it ended, not by a future departure');
    assert.equal((await list({})).total, Object.keys(all).length);
    assert.deepEqual(await bookingViewCounts(hotel.propertyId, now), { date: '2026-12-03', departing: 3, arriving: 3, staying: 3, upcoming: 3, inhouse: 7 });
    console.log('ok: counts match the lists');

    // Every live booking is in exactly one of Today's groups or Upcoming.
    const live = (await Promise.all(['departing', 'arriving', 'staying', 'upcoming'].map(view => names({ view })))).flat();
    assert.equal(new Set(live).size, live.length); assert.equal(live.length, 12);
    const glance: any = await getDashboardGlance(hotel.propertyId, 'Manager', now);
    const codes = (rows: any[]) => [...new Set(rows.map(r => r.confirmationCode.slice(code.length + 1)))].sort();
    assert.deepEqual(codes(glance.departures.waiting), (await names({ view: 'departing' })).sort());
    assert.deepEqual(codes(glance.arrivals.waiting), [...await names({ view: 'arriving' }), 'm-out-arr'].sort());
    console.log('ok: same rules as the dashboard (a booking leaving and arriving shows under Departing)');

    const flags = new Map((await list({})).reservations.map(r => [r.confirmationCode.slice(code.length + 1), r]));
    assert.deepEqual([...flags].filter(([, r]) => r.lateArrival).map(([n]) => n).sort(), ['late', 'm-in-arr', 'm-out-arr']);
    assert.deepEqual([...flags].filter(([, r]) => r.overdueCheckout).map(([n]) => n).sort(), ['dueout', 'm-out-arr', 'overdue']);
    const before = new Map((await list({}, 1, 100, new Date('2026-12-03T10:59:00Z'))).reservations.map(r => [r.confirmationCode.slice(code.length + 1), r.overdueCheckout]));
    assert.equal(before.get('dueout'), false); assert.equal(before.get('overdue'), true);
    assert.equal(flags.get('pending')!.bookedBy, 'online'); assert.equal(flags.get('arrive')!.bookedBy, 'desk'); assert.equal(flags.get('orphan')!.bookedBy, null);
    assert.equal(flags.get('m-part-out')!.reservationRooms.length, 4);
    console.log('ok: late arrival, overdue checkout (hotel checkout time) and who booked');

    await has({ status: 'Expired' }, ['noshow', 'hold'], 'Expired covers both kinds');
    await has({ status: 'NoShow' }, ['noshow', 'hold'], 'old Expired link still works');
    await has({ status: 'Pending' }, ['pending'], 'Awaiting payment');
    await has({ view: 'past', status: 'Cancelled' }, ['cancelfuture'], 'Cancelled stays separate');
    await has({ dateType: 'arriving', fromDate: '2026-12-03', toDate: '2026-12-03' }, ['arrive', 'pending'], 'arriving on a date');
    await has({ dateType: 'departing', fromDate: '2026-12-05', toDate: '2026-12-05' }, ['arrive', 'tomorrow', 'm-out-arr', 'm-in-arr', 'm-part-out'], 'departing on a date');
    await has({ fromDate: '2027-01-01', toDate: '2027-01-31' }, ['faraway'], 'Reports-style link (no type) means arrivals');
    const night = await names({ dateType: 'staying', fromDate: '2026-12-03', toDate: '2026-12-03' });
    assert(!night.includes('dueout') && night.includes('stay') && night.includes('arrive') && !night.includes('tomorrow'));
    console.log('ok: staying tonight excludes guests leaving today');
    await has({ bookedBy: 'online' }, ['hold', 'pending'], 'online, despite an edited Walk-in label');
    await has({ owing: '1' }, ['overdue'], 'owing excludes unpaid holds and closed bookings');
    assert.equal((await names({ sort: 'booked' }))[0], 'orphan'); // created last
    assert.equal((await names({ view: 'upcoming', sort: 'departure' })).at(-1), 'faraway');
    const past = await names({ view: 'past', sort: 'departure' }); assert.equal(past[0], 'cancelfuture');
    console.log('ok: sorting');

    await has({ search: 'guest done', view: 'departing' }, ['done'], 'search covers every booking, whatever the tab');
    await has({ search: 'V3' }, ['m-part-out'], 'search by room number');
    await has({ search: '%' }, [], 'wildcard characters are plain text');
    await prisma.reservationRoom.updateMany({ where: { reservationId: all.stay.reservationId }, data: { occupantName: 'Nana Occupant', roomId: null, roomNumberSnapshot: 'OLD9' } });
    await has({ search: 'nana occ' }, ['stay'], 'search by occupant');
    await has({ search: 'old9' }, ['stay'], 'search by a removed room\'s number');
    assert.equal((await names({ search: `${code}-late` }))[0], 'late');
    await prisma.reservation.update({ where: { reservationId: all.orphan.reservationId }, data: { notes: 'x', guestNameSnapshot: `${code}-late` } });
    assert.equal((await names({ search: `${code}-LATE` }))[0], 'late');
    console.log('ok: an exact code comes first');

    const pages: string[] = []; for (let p = 1; p <= 7; p++) pages.push(...await names({}, p, 3));
    assert.equal(new Set(pages).size, Object.keys(all).length);
    const beyond = await list({}, 999, 10); assert.equal(beyond.page, 2); assert(beyond.reservations.length > 0);
    console.log('ok: paging has no gaps or repeats; a page past the end shows the last one');

    for (const bad of [{ status: 'Nope' }, { view: 'x' }, { sort: '1;drop' }, { fromDate: '2026-02-31' }, { fromDate: '2026-12-05', toDate: '2026-12-01' }, { dateType: 'x' }, { bookedBy: 'x' }, { status: ['Pending', 'Expired'] }]) assert.throws(() => parseBookingFilters(bad));
    console.log('ok: invalid filters refused');

    // Midnight follows the hotel's calendar: 13:00 UTC on 3 Dec is already 4 Dec in Auckland.
    assert.equal((await bookingViewCounts(other.propertyId, now)).date, '2026-12-04');
    const midnight = async (iso: string) => (await list({ view: 'arriving' }, 1, 100, new Date(iso))).reservations.some(r => r.confirmationCode.endsWith('-tomorrow'));
    assert.equal(await midnight('2026-12-03T23:59:59Z'), false); assert.equal(await midnight('2026-12-04T00:00:00Z'), true);
    console.log('ok: midnight boundary in the hotel time zone');

    // Over HTTP with a real session: hotel A never sees hotel B, and switching changes the hotel.
    const app = express(); app.use('/api/reservations', reservationRoutes);
    const token = (propertyId: number) => generateAccessToken({ userId: desk.userId, propertyId, roleId: role.roleId, username: desk.username });
    const owned = await prisma.reservation.create({ data: { propertyId: other.propertyId, confirmationCode: `${code}-B`, status: 'Cancelled', checkInDate: day(0), checkOutDate: day(1), guestNameSnapshot: 'Hotel B guest' } });
    const get = (path: string, propertyId = hotel.propertyId) => request(app).get(`/api/reservations${path}`).auth(token(propertyId), { type: 'bearer' });
    for (const q of [`propertyId=${other.propertyId}&`, '', 'propertyId=0&']) {
      const res = await get(`?${q}limit=100`); assert.equal(res.status, 200);
      assert(res.body.data.length && res.body.data.every((r: any) => r.propertyId === hotel.propertyId));
    }
    assert.equal((await get(`/${owned.reservationId}/stats`)).status, 403);
    assert.equal((await get(`/${owned.reservationId}`)).status, 403);
    assert.equal((await get('', other.propertyId)).status, 401);
    const range = await get(`/date-range?fromDate=2026-11-01&toDate=2027-12-01&propertyId=${other.propertyId}`);
    assert(range.body.data.length && range.body.data.every((r: any) => r.propertyId === hotel.propertyId));
    assert.equal((await get('?status=Nope')).status, 400);
    assert.equal((await get('/view-counts')).status, 200);
    await (prisma as any).propertyMembership.create({ data: { userId: desk.userId, propertyId: other.propertyId } });
    const switched = await get('', other.propertyId);
    assert.deepEqual(switched.body.data.map((r: any) => r.confirmationCode), [`${code}-B`]);
    console.log('ok: cross-hotel reads refused; property switching works');

    if (process.argv.includes('--bulk')) {
      const N = 10000;
      await prisma.reservation.createMany({ data: Array.from({ length: N }, (_, i) => ({ reservationId: `${code}-b${i}`, propertyId: hotel.propertyId, confirmationCode: `${code}-b${i}`, guestNameSnapshot: `Bulk guest ${i}`, guestPhoneSnapshot: `02${String(i).padStart(8, '0')}`, status: (i % 8 ? 'Completed' : 'Cancelled') as any, totalAmount: 100, amountPaid: 100, checkInDate: day(-i % 900 - 2), checkOutDate: day(-i % 900 - 1), createdAt: day(-i % 900 - 5) })) });
      await prisma.reservationRoom.createMany({ data: Array.from({ length: N }, (_, i) => ({ reservationId: `${code}-b${i}`, roomId: rooms[i % 4].roomId, roomNumberSnapshot: `V${i % 4}`, checkInDate: day(-i % 900 - 2), checkOutDate: day(-i % 900 - 1), agreedPricePerNight: 100, status: 'CheckedOut', actualCheckOut: day(-i % 900 - 1) })) });
      await prisma.$executeRawUnsafe('ANALYZE reservations'); await prisma.$executeRawUnsafe('ANALYZE reservation_rooms');
      for (const [label, q, p] of [['departing', { view: 'departing' }, 1], ['inhouse', { view: 'inhouse' }, 1], ['past', { view: 'past' }, 1], ['past page 500', { view: 'past' }, 500], ['all', {}, 1], ['search name', { search: 'guest 77' }, 1], ['arriving dates', { fromDate: '2026-05-01', toDate: '2026-05-02' }, 1]] as any[]) {
        await list(q, p, 10); const times: number[] = [];
        for (let i = 0; i < 5; i++) { const t = performance.now(); await list(q, p, 10); times.push(performance.now() - t); }
        console.log(`  ${label}: ${Math.round(times.sort((a, b) => a - b)[2])} ms`);
      }
      const t = performance.now(); await bookingViewCounts(hotel.propertyId, now); console.log(`  counts: ${Math.round(performance.now() - t)} ms`);
    }
    console.log('\nAll booking view checks passed.');
  } finally {
    const ids = [hotel.propertyId, other.propertyId];
    await prisma.reservation.deleteMany({ where: { propertyId: { in: ids } } });
    await prisma.property.deleteMany({ where: { propertyId: { in: ids } } });
    if (platform) await prisma.platformGuest.delete({ where: { guestId: platform.guestId } });
    await prisma.$disconnect();
  }
}
main().then(() => process.exit(0)).catch((error) => { console.error(error); process.exit(1); });
