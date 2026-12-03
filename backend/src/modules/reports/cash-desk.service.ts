// Cash leaving the desk for something other than a guest refund, and notes between shifts.
// Nothing is edited or deleted: a mistake is reversed with a linked entry, a note is only marked as read.
import { atProperty } from '../../shared/utils/property-access';
import { prisma } from '../../shared/utils/prisma';

type Actor = { userId: number; propertyId: number };
const fail = (message: string, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const text = (value: unknown, min: number, max: number, message: string) => {
  const clean = typeof value === 'string' ? value.trim() : '';
  if (clean.length < min || clean.length > max) throw fail(message);
  return clean;
};
async function staffAccount(db: any, actor: Actor) {
  const user = await db.user.findFirst({ where: { userId: actor.userId, ...atProperty(actor.propertyId), isActive: true }, include: { role: true } });
  if (!user || !['Manager', 'Receptionist'].includes(user.role.roleName)) throw fail('Front desk staff required.', 403);
  return user;
}
const log = (tx: any, actor: Actor, entityType: string, entityId: number, action: string, newData: any, oldData?: any) =>
  tx.auditLog.create({ data: { propertyId: actor.propertyId, userId: actor.userId, entityType, entityId, action, newData, ...(oldData ? { oldData } : {}) } });

export async function payOutCash(actor: Actor, input: any) {
  const amount = Number(input?.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 99999999 || Math.round(amount * 100) / 100 !== amount) throw fail('Enter the amount taken out, with at most two decimal places.');
  const reason = text(input.reason, 5, 300, 'Say what the cash was used for (5 to 300 characters).');
  return prisma.$transaction(async tx => {
    const user = await staffAccount(tx, actor);
    const staffUserId = input.staffUserId === undefined || input.staffUserId === null || input.staffUserId === '' ? actor.userId : Number(input.staffUserId);
    if (!Number.isSafeInteger(staffUserId)) throw fail('Choose a staff member.');
    if (user.role.roleName !== 'Manager' && staffUserId !== actor.userId) throw fail('You can only record cash taken from your own desk money.', 403);
    const staff = await tx.user.findFirst({ where: { userId: staffUserId, ...atProperty(actor.propertyId) }, select: { userId: true, fullName: true } });
    if (!staff) throw fail('Staff member not found for this hotel.', 404);
    const saved = await tx.cashMovement.create({ data: { propertyId: actor.propertyId, staffUserId, staffName: staff.fullName, amount, reason, occurredAt: new Date(), recordedBy: actor.userId, recordedByName: user.fullName } });
    await log(tx, actor, 'CashMovement', saved.cashMovementId, 'CashPaidOut', { cashMovementId: saved.cashMovementId, staffUserId, staffName: staff.fullName, amount, method: 'Cash', reason });
    return saved;
  });
}

// The reversal counts on the same day as the mistake, so that day's expected cash is put right.
export async function reverseCashPaidOut(actor: Actor, movementId: unknown, input: any) {
  const id = Number(movementId);
  if (!Number.isSafeInteger(id) || id < 1) throw fail('Entry not found.', 404);
  const reason = text(input?.reason, 5, 300, 'Enter a reason between 5 and 300 characters.');
  return prisma.$transaction(async tx => {
    const user = await staffAccount(tx, actor);
    const found = await tx.cashMovement.findFirst({ where: { cashMovementId: id, propertyId: actor.propertyId }, include: { reversedBy: true } });
    if (!found) throw fail('Entry not found.', 404);
    if (user.role.roleName !== 'Manager' && found.staffUserId !== actor.userId) throw fail('You can only reverse your own entries.', 403);
    if (found.reversesMovementId !== null) throw fail('A reversal cannot be reversed. Record the paid-out again if needed.');
    if (found.reversedBy) throw fail('This entry was already reversed.', 409);
    const saved = await tx.cashMovement.create({ data: { propertyId: actor.propertyId, staffUserId: found.staffUserId, staffName: found.staffName, amount: -Number(found.amount), reason, occurredAt: found.occurredAt, recordedBy: actor.userId, recordedByName: user.fullName, reversesMovementId: id } });
    await log(tx, actor, 'CashMovement', saved.cashMovementId, 'CashPaidOutReversed', { cashMovementId: saved.cashMovementId, reversesMovementId: id, staffUserId: found.staffUserId, staffName: found.staffName, amount: -Number(found.amount), method: 'Cash', reason }, { cashMovementId: id, amount: Number(found.amount), reason: found.reason, recordedByName: found.recordedByName });
    return saved;
  }).catch((error: any) => { if (error.code === 'P2002') throw fail('This entry was already reversed.', 409); throw error; });
}

const NOTE_DAYS = 14;
export async function listShiftNotes(actor: Actor) {
  await staffAccount(prisma, actor);
  return prisma.shiftNote.findMany({ where: { propertyId: actor.propertyId, createdAt: { gte: new Date(Date.now() - NOTE_DAYS * 86400000) } }, orderBy: [{ createdAt: 'desc' }], take: 50 });
}
export async function addShiftNote(actor: Actor, input: any) {
  const note = text(input?.note, 3, 1000, 'Write a note of 3 to 1000 characters.');
  return prisma.$transaction(async tx => {
    const user = await staffAccount(tx, actor);
    const saved = await tx.shiftNote.create({ data: { propertyId: actor.propertyId, note, createdBy: actor.userId, createdByName: user.fullName } });
    await log(tx, actor, 'ShiftNote', saved.shiftNoteId, 'ShiftNoteAdded', { shiftNoteId: saved.shiftNoteId, summary: note.slice(0, 200), note });
    return saved;
  });
}
export async function acknowledgeShiftNote(actor: Actor, noteId: unknown) {
  const id = Number(noteId);
  if (!Number.isSafeInteger(id) || id < 1) throw fail('Note not found.', 404);
  return prisma.$transaction(async tx => {
    const user = await staffAccount(tx, actor);
    const note = await tx.shiftNote.findFirst({ where: { shiftNoteId: id, propertyId: actor.propertyId } });
    if (!note) throw fail('Note not found.', 404);
    if (note.createdBy === actor.userId) throw fail('Another staff member marks your note as read.');
    const updated = await tx.shiftNote.updateMany({ where: { shiftNoteId: id, acknowledgedAt: null }, data: { acknowledgedBy: actor.userId, acknowledgedByName: user.fullName, acknowledgedAt: new Date() } });
    if (updated.count === 1) await log(tx, actor, 'ShiftNote', id, 'ShiftNoteAcknowledged', { shiftNoteId: id, summary: note.note.slice(0, 200), writtenBy: note.createdByName });
    return tx.shiftNote.findUniqueOrThrow({ where: { shiftNoteId: id } });
  });
}
