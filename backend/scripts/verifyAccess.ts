// Access rules: settings are manager-only and audited; guests and reports stay inside the hotel.
import { start } from './lib/deskFixture';
import propertyRoutes from '../src/modules/property/property.routes';
import guestRoutes from '../src/modules/guest/guest.routes';
import reportRoutes from '../src/modules/reports/report.routes';
import roomRoutes from '../src/modules/room/room.routes';

start('access', async ({ hotel, other, desk, manager, otherDesk, otherBoss, otherType, api, prisma, assert }) => {
  const props = await api('/p', propertyRoutes), guests = await api('/g', guestRoutes), reports = await api('/r', reportRoutes), rooms = await api('/rooms', roomRoutes);
  const id = hotel.propertyId;
  assert.equal((await props.call(desk, 'PUT', `/p/${id}`, { taxPercentage: 1 })).status, 403, 'receptionist cannot change settings');
  assert.equal((await props.call(otherBoss, 'PUT', `/p/${id}`, { taxPercentage: 1 })).status, 403, 'another hotel cannot change settings');
  const saved = await props.call(manager, 'PUT', `/p/${id}`, { taxPercentage: 12.5, replaceMoolreKeys: true, moolreUsername: 'user', moolrePublicKey: 'SECRETKEY', moolreAccountNumber: '555666' });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  const log: any = await prisma.auditLog.findFirst({ where: { propertyId: id, action: 'HotelSettingsChanged' } });
  assert.equal(log.newData.moolrePublicKey, 'changed'); assert.equal(Number(log.newData.taxPercentage), 12.5); assert(!JSON.stringify(log).includes('SECRETKEY')); assert.equal(log.userId, manager.userId);
  await props.call(manager, 'PUT', `/p/${id}`, { taxPercentage: 12.5 });
  assert.equal(await prisma.auditLog.count({ where: { propertyId: id, action: 'HotelSettingsChanged' } }), 1, 'no-change saves are not logged');

  const made = await guests.call(desk, 'POST', '/g', { propertyId: other.propertyId, fullName: 'Ama Test', phone: '0244000111' });
  assert.equal(made.status, 201); assert.equal(made.body.data.propertyId, id, 'sent hotel ID ignored');
  const g = made.body.data.guestId;
  for (const path of ['', '/stats', '/reservations']) {
    assert.equal((await guests.call(desk, 'GET', `/g/${g}${path}`)).status, 200);
    assert.equal((await guests.call(otherDesk, 'GET', `/g/${g}${path}`)).status, 403, path);
  }
  assert.equal((await guests.call(desk, 'PUT', `/g/${g}`, { fullName: 'Ama Edited' })).status, 200);
  const edit: any = await prisma.auditLog.findFirst({ where: { propertyId: id, action: 'GuestUpdated' } });
  assert.deepEqual([edit.oldData, edit.newData.changed, edit.userId], [{ fullName: 'Ama Test' }, ['fullName'], desk.userId]);
  assert.equal((await guests.call(otherDesk, 'DELETE', `/g/${g}`)).status, 403);
  assert.equal((await guests.call(desk, 'DELETE', `/g/${g}`)).status, 200);
  assert.equal(await prisma.auditLog.count({ where: { propertyId: id, action: 'GuestDeactivated' } }), 1);

  for (const path of ['', '/financial', '/time-series', '/categories']) {
    assert.equal((await reports.call(desk, 'GET', `/r${path}`)).status, 403, `receptionist blocked from ${path}`);
    assert.notEqual((await reports.call(manager, 'GET', `/r${path}`)).status, 403, `manager allowed at ${path}`);
  }
  const plan = await rooms.call(otherBoss, 'POST', '/rooms/rate-plans', { propertyId: id, roomTypeId: otherType.roomTypeId, planName: 'Test' });
  if (plan.status === 201) assert.equal(plan.body.data.propertyId, other.propertyId);
  for (const a of [props, guests, reports, rooms]) a.close();
});
