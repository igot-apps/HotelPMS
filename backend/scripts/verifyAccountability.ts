// Reasons, audit coverage and the activity log.
import { start } from './lib/deskFixture';
import reservationRoutes from '../src/modules/reservation/reservation.routes';
import { getActivityLog } from '../src/modules/reports/activity-log.service';
import { expireUnarrivedStays } from '../src/modules/reservation/recovery.service';

start('account', async ({ hotel, desk, desk2, manager, otherDesk, newRoom, book, audits, iso, api, prisma, assert }) => {
  const r = await api('/v', reservationRoutes);
  // Cancellation reason: recorded; missing is accepted (older browser); too short is refused.
  const a = await book([{ room: await newRoom(), from: 1, to: 3 }], { pay: [100] }), b = await book([{ room: await newRoom(), from: 1, to: 3 }]);
  assert.equal((await r.call(desk, 'DELETE', `/v/${a.reservationId}`, { reason: 'no' })).status, 400);
  assert.equal((await r.call(otherDesk, 'DELETE', `/v/${a.reservationId}`, { reason: 'Not my hotel' })).status, 403);
  const done = await r.call(desk, 'DELETE', `/v/${a.reservationId}`, { reason: 'Guest changed plans' });
  assert.equal(done.status, 200, JSON.stringify(done.body));
  assert.equal((await audits(a.reservationId))[0].newData.reason, 'Guest changed plans');
  assert.equal((await r.call(desk, 'DELETE', `/v/${b.reservationId}`)).status, 200);
  assert.equal((await audits(b.reservationId))[0].newData.reason, 'No reason given (older app)');
  // Extension reason.
  const c = await book([{ room: await newRoom(), from: 0, to: 2, status: 'CheckedIn' }], { status: 'InHouse' });
  assert.equal((await r.call(desk, 'PATCH', `/v/rooms/${c.reservationRooms[0].reservationRoomId}/extend`, { newCheckOutDate: iso(3), reason: 'Flight moved' })).status, 200);
  assert.equal((await audits(c.reservationId)).find((x: any) => x.action === 'Correction:correct-date').newData.reason, 'Flight moved');
  // Notes and source edits are audited; no-change saves are not.
  for (let i = 0; i < 2; i++) assert.equal((await r.call(desk2, 'PUT', `/v/${c.reservationId}`, { notes: 'Late arrival', source: 'Phone' })).status, 200);
  const edits = (await audits(c.reservationId)).filter((x: any) => x.action === 'BookingDetailsUpdated');
  assert.equal(edits.length, 1); assert.equal(edits[0].newData.value.notes, 'Late arrival'); assert.equal(edits[0].userId, desk2.userId);
  assert.equal((await r.call(otherDesk, 'PUT', `/v/${c.reservationId}`, { notes: 'x' })).status, 403);
  // Automatic expiry carries the hotel and shows as System.
  const d = await book([{ room: await newRoom(), from: -2, to: 0 }], { pay: [50] });
  await expireUnarrivedStays(hotel.propertyId, { force: true });
  assert.equal((await audits(d.reservationId))[0].propertyId, hotel.propertyId);
  const log = await getActivityLog(manager.userId, hotel.propertyId, {});
  assert.equal(log.items.find((x: any) => x.action === 'RoomExpired')!.staffName, 'System');
  const ex = await getActivityLog(manager.userId, hotel.propertyId, { kind: 'exceptions' });
  assert.deepEqual(ex.items.map((x: any) => x.exception), ['Cancelled after payment']);
  assert.equal((await getActivityLog(manager.userId, hotel.propertyId, { staffId: 'auto' })).items.every((x: any) => x.staffName === 'System'), true);
  await assert.rejects(() => getActivityLog(desk.userId, hotel.propertyId, {}), /Only the hotel manager/);
  r.close();
});
