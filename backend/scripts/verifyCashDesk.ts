// Cash paid out, linked reversals, hidden expected cash and shift notes. LOCAL only.
import { start } from './lib/deskFixture';
import dashboard from '../src/modules/dashboard/dashboard.routes';
import { cashReconciliation, cashReconciliationRange } from '../src/modules/reports/cash-reconciliation.service';
import { getActivityLog } from '../src/modules/reports/activity-log.service';

start('cashdesk', async ({ hotel, desk, desk2, manager, otherDesk, otherBoss, newRoom, book, iso, api, prisma, assert }) => {
  const a = await api('/d', dashboard);
  const mine = async (w: any) => (await cashReconciliation(w)).staff.find((r: any) => r.userId === desk.userId) as any;
  await book([{ room: await newRoom(), from: 0, to: 2, status: 'CheckedIn' }], { status: 'InHouse', pay: [500] });
  // Hidden until counted, for the receptionist only.
  assert.equal((await mine(desk)).expectedCash, null); assert.equal((await mine(desk)).cashTaken, null); assert.equal((await mine(manager)).expectedCash, 500);
  // Paid out lowers expected cash on the day view, the range view and the saved count alike.
  const p = await a.call(desk, 'POST', '/d/cash-paid-outs', { amount: 120, reason: 'Fuel for the generator' }); assert.equal(p.status, 201);
  const id = p.body.data.cashMovementId;
  assert.equal((await mine(manager)).expectedCash, 380);
  const range = (await cashReconciliationRange(manager, iso(-1), iso(0))).staff.find((r: any) => r.userId === desk.userId)!; assert.equal(range.expectedCash, 380);
  const count = await a.call(desk, 'POST', '/d/cash-counts', { countedAmount: 380 }); assert.equal(count.body.data.difference, 0);
  assert.equal((await mine(desk)).expectedCash, 380, 'shown after the count');
  // Refusals.
  for (const [w, body] of [[desk, { amount: 0, reason: 'Nothing at all' }], [desk, { amount: 10.001, reason: 'Too many decimals' }], [desk, { amount: 5, reason: 'no' }]] as any[]) assert.equal((await a.call(w, 'POST', '/d/cash-paid-outs', body)).status, 400);
  assert.equal((await a.call(desk, 'POST', '/d/cash-paid-outs', { amount: 5, reason: 'Not my cash', staffUserId: desk2.userId })).status, 403);
  assert.equal((await a.call(manager, 'POST', '/d/cash-paid-outs', { amount: 5, reason: 'Wrong hotel', staffUserId: otherDesk.userId })).status, 404);
  assert.equal((await a.call(desk2, 'POST', `/d/cash-paid-outs/${id}/reverse`, { reason: 'Not mine to reverse' })).status, 403);
  assert.equal((await a.call(otherBoss, 'POST', `/d/cash-paid-outs/${id}/reverse`, { reason: 'Other hotel' })).status, 404);
  // Reversed at the same moment by two people: once. The change after the count is explained.
  const both = await Promise.all([a.call(desk, 'POST', `/d/cash-paid-outs/${id}/reverse`, { reason: 'Fuel was not bought' }), a.call(manager, 'POST', `/d/cash-paid-outs/${id}/reverse`, { reason: 'Fuel was not bought' })]);
  assert.deepEqual(both.map((x: any) => x.status).sort(), [201, 409], JSON.stringify(both));
  const row = await mine(manager); assert.equal(row.expectedCash, 500); assert.equal(row.changedSinceCount, true); assert(row.changesAfterCount.some((c: any) => c.kind === 'paid-out' && c.effect === 120));
  assert.equal(await prisma.cashMovement.count({ where: { propertyId: hotel.propertyId } }), 2, 'original kept');
  assert.equal((await cashReconciliation(desk2)).movements.length, 0); assert.equal((await cashReconciliation(manager)).movements.length, 2);
  // Shift notes: other hotel cannot see or read them; author cannot mark their own; read once.
  const n = (await a.call(desk, 'POST', '/d/shift-notes', { note: 'Room 301 pays in the morning' })).body.data;
  assert.equal((await a.call(otherDesk, 'GET', '/d/shift-notes')).body.data.length, 0); assert.equal((await a.call(otherDesk, 'POST', `/d/shift-notes/${n.shiftNoteId}/acknowledge`, {})).status, 404);
  assert.equal((await a.call(desk, 'POST', `/d/shift-notes/${n.shiftNoteId}/acknowledge`, {})).status, 400);
  assert((await a.call(desk2, 'POST', `/d/shift-notes/${n.shiftNoteId}/acknowledge`, {})).body.data.acknowledgedAt);
  assert.equal((await a.call(manager, 'POST', `/d/shift-notes/${n.shiftNoteId}/acknowledge`, {})).body.data.acknowledgedBy, desk2.userId, 'first reader stays');
  // The manager sees everything in the activity log and the exceptions.
  const log: any = await getActivityLog(manager.userId, hotel.propertyId, {} as any), list = JSON.stringify(log);
  for (const word of ['Cash paid out', 'Cash paid-out reversed', 'Shift note added', 'Shift note read']) assert(list.includes(word), word);
  const ex = JSON.stringify(await getActivityLog(manager.userId, hotel.propertyId, { kind: 'exceptions' } as any)); assert(ex.includes('Cash taken from the desk') && ex.includes('Fuel'));
  a.close();
});
