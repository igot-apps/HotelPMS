import { prisma } from '../../shared/utils/prisma';
import { atProperty } from '../../shared/utils/property-access';
import { bookingTimeline, quoted, snapshotDiff } from '../reservation/booking-timeline.service';
import { getActivityLog } from '../reports/activity-log.service';
import { dayBounds, hotelDate } from '../reports/daily-overview.service';
import * as reportService from '../reports/report.service';
import { cashReconciliationRange } from '../reports/cash-reconciliation.service';

// Read-only lookups for the manager assistant. Every one runs for the signed-in manager's current hotel:
// the hotel comes from the session (ctx), never from the model's arguments. Nothing here writes data.
// Figures come from the same services as the PMS screens (reports, cash, activity log, booking timeline).
// Guest phone numbers, emails and ID numbers are never returned. Staff-typed text (reasons, notes) is
// returned as quoted data only.

export type ToolCtx = { userId: number; propertyId: number; timeZone: string; today: string };
type Args = Record<string, unknown>;
const fail = (message: string) => Object.assign(new Error(message), { toolError: true });
const money = (n: unknown) => Math.round(Number(n || 0) * 100) / 100;
const DAY = 86_400_000;
const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
const link = (reservationId: string) => `/bookings/${reservationId}`;
const str = (v: unknown, max = 80) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** A period of whole hotel days. Defaults to this month so far. */
export function period(ctx: ToolCtx, from: unknown, to: unknown, maxDays = 366) {
  const end = isDate(to) ? to : ctx.today;
  const start = isDate(from) ? from : `${end.slice(0, 8)}01`;
  if (start > end) throw fail('The start date must be on or before the end date.');
  const days = (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / DAY + 1;
  if (days > maxDays) throw fail(`Choose a period of at most ${maxDays} days for this question.`);
  return { from: start, to: end, days, gte: dayBounds(start, ctx.timeZone).gte, lt: dayBounds(end, ctx.timeZone).lt };
}

async function staffOf(ctx: ToolCtx) {
  return prisma.user.findMany({ where: atProperty(ctx.propertyId), select: { userId: true, fullName: true, isActive: true, role: { select: { roleName: true } } }, orderBy: { fullName: 'asc' } });
}
/** A staff member of this hotel by name (or part of it) or id. Ambiguous names are refused, never guessed. */
async function staffMember(ctx: ToolCtx, value: unknown) {
  if (value === undefined || value === null || value === '') return null;
  const staff = await staffOf(ctx);
  const text = String(value).trim().toLowerCase();
  const byId = staff.find(s => String(s.userId) === text);
  if (byId) return byId;
  const exact = staff.filter(s => s.fullName.toLowerCase() === text);
  const matches = exact.length ? exact : staff.filter(s => s.fullName.toLowerCase().includes(text));
  if (matches.length === 1) return matches[0];
  if (!matches.length) throw fail(`No staff member named "${String(value).slice(0, 60)}" works in this hotel. Staff: ${staff.map(s => s.fullName).join(', ')}.`);
  throw fail(`More than one staff member matches "${String(value).slice(0, 60)}": ${matches.map(s => s.fullName).join(', ')}. Ask which one.`);
}

const bookingRef = (r: { reservationId: string; confirmationCode: string; guestNameSnapshot?: string | null }) => ({ code: r.confirmationCode, guest: r.guestNameSnapshot || null, link: link(r.reservationId) });

// ---- Phase 1: investigations ---------------------------------------------------------------------------

async function findBookings(ctx: ToolCtx, a: Args) {
  const search = str(a.search, 60);
  const status = ['Pending', 'Confirmed', 'InHouse', 'Completed', 'Cancelled', 'Expired', 'NoShow'].includes(String(a.status)) ? String(a.status) : undefined;
  const range = a.from || a.to ? period(ctx, a.from, a.to) : null;
  const limit = Math.min(25, Math.max(1, Number(a.limit) || 10));
  const rows = await prisma.reservation.findMany({
    where: { propertyId: ctx.propertyId, ...(status ? { status: status as any } : {}),
      ...(search ? { OR: [{ confirmationCode: { contains: search, mode: 'insensitive' } }, { guestNameSnapshot: { contains: search, mode: 'insensitive' } }, { reservationRooms: { some: { roomNumberSnapshot: search } } }] } : {}),
      ...(range ? { checkInDate: { lt: range.lt }, checkOutDate: { gte: range.gte } } : {}) },
    select: { reservationId: true, confirmationCode: true, guestNameSnapshot: true, status: true, source: true, checkInDate: true, checkOutDate: true, totalAmount: true, amountPaid: true, createdAt: true, reservationRooms: { select: { roomNumberSnapshot: true, removedAt: true } } },
    orderBy: { createdAt: 'desc' }, take: limit + 1,
  });
  return {
    bookings: rows.slice(0, limit).map(r => ({ ...bookingRef(r), status: r.status, source: r.source, arrival: r.checkInDate.toISOString().slice(0, 10), departure: r.checkOutDate.toISOString().slice(0, 10),
      rooms: r.reservationRooms.filter(x => !x.removedAt).map(x => x.roomNumberSnapshot), total: money(r.totalAmount), paid: money(r.amountPaid), createdAt: r.createdAt.toISOString() })),
    more: rows.length > limit,
  };
}

async function bookingHistory(ctx: ToolCtx, a: Args) {
  const t: any = await bookingTimeline(ctx.propertyId, a.booking);
  // Compact for the model: drop empty fields.
  t.events = t.events.map((e: any) => Object.fromEntries(Object.entries(e).filter(([, v]) => v !== null && v !== false && !(Array.isArray(v) && !v.length))));
  return t;
}

async function staffList(ctx: ToolCtx) {
  return { staff: (await staffOf(ctx)).map(s => ({ staffId: s.userId, name: s.fullName, role: s.role.roleName, active: s.isActive })) };
}

async function staffActivity(ctx: ToolCtx, a: Args) {
  const p = period(ctx, a.from, a.to, 92);
  const automatic = a.staff === 'system' || a.staff === 'online';
  const member = automatic ? null : await staffMember(ctx, a.staff);
  const kind = ['stays', 'bookings', 'money', 'corrections', 'settings', 'exceptions'].includes(String(a.kind)) ? String(a.kind) : undefined;
  const items: any[] = []; let total = 0; let truncated = false;
  for (let page = 1; page <= 8; page++) {
    const log: any = await getActivityLog(ctx.userId, ctx.propertyId, { from: p.from, to: p.to, staffId: automatic ? 'auto' : member ? String(member.userId) : undefined, kind, page: String(page) });
    items.push(...log.items); total = log.total; truncated = log.truncated;
    if (page >= log.totalPages) break;
  }
  const counts: Record<string, number> = {};
  for (const i of items) counts[i.label] = (counts[i.label] || 0) + 1;
  return {
    staff: member ? { name: member.fullName, role: member.role.roleName, active: member.isActive } : automatic ? 'System and online guests' : 'Everyone', from: p.from, to: p.to, kind: kind || 'all',
    totalActions: total, countsByAction: counts, needingAttention: items.filter(i => i.exception).length,
    actions: items.slice(0, 120).map(i => ({ at: i.at, action: i.label, by: i.staffName, detail: quoted(i.detail, 200), attention: i.exception || undefined, booking: i.confirmationCode || undefined, link: i.reservationId ? link(i.reservationId) : undefined })),
    listedActions: Math.min(items.length, 120), cutOff: truncated || total > items.length,
  };
}

async function moneyRecords(ctx: ToolCtx, a: Args) {
  const p = period(ctx, a.from, a.to);
  const member = await staffMember(ctx, a.staff);
  const type = String(a.type || '');
  if (type === 'refunds') {
    const rows = await prisma.refund.findMany({ where: { propertyId: ctx.propertyId, returnedAt: { gte: p.gte, lt: p.lt }, ...(member ? { returnedBy: member.userId } : {}) },
      include: { reservation: { select: { reservationId: true, confirmationCode: true, guestNameSnapshot: true } }, request: { select: { input: true } } }, orderBy: { returnedAt: 'asc' }, take: 300 });
    const real = rows.filter(r => !r.isSimulated);
    const byStaff = new Map<string, { name: string; count: number; total: number; reversals: number }>();
    for (const r of real) { const s = byStaff.get(r.returnedByName) || { name: r.returnedByName, count: 0, total: 0, reversals: 0 }; if (Number(r.amount) < 0) s.reversals++; else s.count++; s.total = money(s.total + Number(r.amount)); byStaff.set(r.returnedByName, s); }
    return { type, from: p.from, to: p.to, staff: member?.fullName, count: real.filter(r => Number(r.amount) > 0).length, reversals: real.filter(r => Number(r.amount) < 0).length,
      netRefunded: money(real.reduce((s, r) => s + Number(r.amount), 0)), simulatedNotCounted: rows.length - real.length,
      byStaff: [...byStaff.values()].sort((x, y) => y.total - x.total),
      refunds: rows.slice(0, 150).map(r => ({ refundId: r.refundId, at: r.returnedAt.toISOString(), amount: money(r.amount), method: r.method, by: r.returnedByName, ...bookingRef(r.reservation), fromPaymentId: r.paymentId,
        reversal: Number(r.amount) < 0 || undefined, simulated: r.isSimulated || undefined, reason: quoted((r.request?.input as any)?.reason), policyException: (r.request?.input as any)?.policyException || undefined })), cutOff: rows.length === 300 };
  }
  if (type === 'payments' || type === 'voided_payments') {
    const voided = type === 'voided_payments';
    if (voided) {
      // When and by whom a payment was voided is in its correction entry.
      const logs = await prisma.auditLog.findMany({ where: { action: 'Correction:correct-payment', createdAt: { gte: p.gte, lt: p.lt }, OR: [{ propertyId: ctx.propertyId }, { propertyId: null, user: { propertyId: ctx.propertyId } }], ...(member ? { userId: member.userId } : {}) }, orderBy: { createdAt: 'asc' }, take: 300 });
      const ids = [...new Set(logs.map(l => l.reservationId).filter(Boolean))] as string[];
      const res = new Map((await prisma.reservation.findMany({ where: { reservationId: { in: ids }, propertyId: ctx.propertyId }, select: { reservationId: true, confirmationCode: true, guestNameSnapshot: true } })).map(r => [r.reservationId, r]));
      const payIds = logs.map(l => Number((l.newData as any)?.value?.result?.paymentId)).filter(Number.isInteger);
      const pays = new Map((await prisma.payment.findMany({ where: { paymentId: { in: payIds }, reservation: { propertyId: ctx.propertyId } }, include: { receiver: { select: { fullName: true } } } })).map(x => [x.paymentId, x]));
      const names = new Map((await staffOf(ctx)).map(s => [s.userId, s.fullName]));
      const list = logs.filter(l => l.reservationId && res.has(l.reservationId)).map(l => {
        const r: any = (l.newData as any)?.value?.result || {};
        const original = pays.get(Number(r.paymentId));
        return { at: l.createdAt.toISOString(), correctedBy: l.userId ? names.get(l.userId) || 'Former staff' : 'System', ...bookingRef(res.get(l.reservationId!)!), voidedPaymentId: r.paymentId, originalAmount: money(r.oldAmount), newAmount: money(r.newAmount),
          difference: money(Number(r.newAmount) - Number(r.oldAmount)), replacementPaymentId: r.replacementPaymentId || null, movedToAnotherBooking: Boolean(r.targetReservationId) || undefined,
          originalMethod: original?.paymentMethod, originallyCollectedBy: original?.receiver?.fullName || undefined, originallyRecordedFor: original?.paymentDate.toISOString().slice(0, 10), reason: quoted((l.newData as any)?.reason) };
      });
      return { type, from: p.from, to: p.to, staff: member?.fullName, count: list.length, reduced: list.filter(x => x.difference < 0).length, totalReduction: money(list.filter(x => x.difference < 0).reduce((s, x) => s + x.difference, 0)), corrections: list };
    }
    const rows = await prisma.payment.findMany({ where: { reservation: { propertyId: ctx.propertyId }, paymentDate: { gte: p.gte, lt: p.lt }, ...(member ? { receivedBy: member.userId } : {}) },
      include: { receiver: { select: { fullName: true } }, reservation: { select: { reservationId: true, confirmationCode: true, guestNameSnapshot: true } } }, orderBy: { paymentDate: 'asc' }, take: 500 });
    const completed = rows.filter(r => r.status === 'Completed');
    const group = (key: (r: any) => string) => { const m = new Map<string, { name: string; count: number; total: number }>(); for (const r of completed) { const k = key(r); const g = m.get(k) || { name: k, count: 0, total: 0 }; g.count++; g.total = money(g.total + Number(r.amount)); m.set(k, g); } return [...m.values()].sort((x, y) => y.total - x.total); };
    return { type, from: p.from, to: p.to, staff: member?.fullName, completedCount: completed.length, completedTotal: money(completed.reduce((s, r) => s + Number(r.amount), 0)),
      notCompleted: rows.filter(r => r.status !== 'Completed').map(r => ({ paymentId: r.paymentId, status: r.status, amount: money(r.amount), ...bookingRef(r.reservation) })),
      byMethod: group(r => r.paymentMethod), byStaff: group(r => r.verifiedProvider ? `Online / ${r.verifiedProvider}` : r.receiver?.fullName || 'Unknown'),
      payments: rows.slice(0, 150).map(r => ({ paymentId: r.paymentId, at: r.paymentDate.toISOString(), amount: money(r.amount), method: r.paymentMethod, status: r.status, by: r.verifiedProvider ? `Online / ${r.verifiedProvider}` : r.receiver?.fullName, replacesPaymentId: r.replacesPaymentId || undefined, ...bookingRef(r.reservation) })), cutOff: rows.length === 500 };
  }
  if (type === 'cash_paid_out') {
    const rows = await prisma.cashMovement.findMany({ where: { propertyId: ctx.propertyId, occurredAt: { gte: p.gte, lt: p.lt }, ...(member ? { staffUserId: member.userId } : {}) }, orderBy: { occurredAt: 'asc' }, take: 300 });
    return { type, from: p.from, to: p.to, net: money(rows.reduce((s, r) => s + Number(r.amount), 0)), entries: rows.map(r => ({ at: r.occurredAt.toISOString(), amount: money(r.amount), fromDeskOf: r.staffName, recordedBy: r.recordedByName, reason: quoted(r.reason), reversal: r.reversesMovementId ? true : undefined })) };
  }
  if (type === 'extra_charges') {
    const rows = await prisma.reservationCharge.findMany({ where: { propertyId: ctx.propertyId, createdAt: { gte: p.gte, lt: p.lt }, ...(member ? { recordedBy: member.userId } : {}) }, include: { reservation: { select: { reservationId: true, confirmationCode: true, guestNameSnapshot: true } } }, orderBy: { createdAt: 'asc' }, take: 300 });
    return { type, from: p.from, to: p.to, net: money(rows.reduce((s, r) => s + Number(r.amount), 0)), reversals: rows.filter(r => r.reversesChargeId).length,
      charges: rows.map(r => ({ at: r.createdAt.toISOString(), amount: money(r.amount), description: quoted(r.description, 120), by: r.recordedByName, reason: quoted(r.reason), reversal: r.reversesChargeId ? true : undefined, ...bookingRef(r.reservation) })) };
  }
  throw fail('Choose type: refunds, payments, voided_payments, cash_paid_out or extra_charges.');
}

// ---- Patterns across bookings -------------------------------------------------------------------------

export const PATTERNS = ['departure_changed_after_payment', 'departure_changed_after_receipt', 'cancelled_after_check_in', 'repeated_corrections', 'voided_and_replaced_payments',
  'payment_reduced_after_receipt', 'price_below_hotel_rate', 'refund_soon_after_payment', 'checkout_with_balance', 'total_differs_from_original'] as const;
const CHECKED_IN = ['CheckedIn', 'ReservationCheckin', 'Correction:early-arrival', 'LateArrivalEntered', 'LateStayEntered'];

async function auditsIn(ctx: ToolCtx, p: ReturnType<typeof period>, actions: string[] | { startsWith: string }) {
  return prisma.auditLog.findMany({ where: { reservationId: { not: null }, createdAt: { gte: p.gte, lt: p.lt }, action: Array.isArray(actions) ? { in: actions } : actions,
    OR: [{ propertyId: ctx.propertyId }, { propertyId: null, user: { propertyId: ctx.propertyId } }] }, orderBy: { createdAt: 'asc' }, take: 2000 });
}
async function bookingsById(ctx: ToolCtx, ids: string[]) {
  const rows = ids.length ? await prisma.reservation.findMany({ where: { reservationId: { in: [...new Set(ids)] }, propertyId: ctx.propertyId }, select: { reservationId: true, confirmationCode: true, guestNameSnapshot: true, totalAmount: true, amountPaid: true, status: true, originalTerms: true } }) : [];
  return new Map(rows.map(r => [r.reservationId, r]));
}

export async function findCases(ctx: ToolCtx, a: Args) {
  const pattern = String(a.pattern || '');
  if (!(PATTERNS as readonly string[]).includes(pattern)) throw fail(`Choose a pattern: ${PATTERNS.join(', ')}.`);
  const p = period(ctx, a.from, a.to);
  const names = new Map((await staffOf(ctx)).map(s => [s.userId, s.fullName]));
  const by = (userId: number | null) => (userId ? names.get(userId) || 'Former staff' : 'System');
  const out = (cases: any[], extra: any = {}) => ({ pattern, from: p.from, to: p.to, count: cases.length, cases: cases.slice(0, 60), cutOff: cases.length > 60 || undefined, ...extra });

  if (pattern === 'departure_changed_after_payment' || pattern === 'departure_changed_after_receipt') {
    const logs = (await auditsIn(ctx, p, { startsWith: 'Correction:' })).map(l => ({ l, changes: snapshotDiff((l.oldData as any)?.value, (l.newData as any)?.value?.reservation ?? (l.newData as any)?.value) }))
      .filter(x => x.changes.some(c => /departure$/i.test(c.field)));
    const ids = logs.map(x => x.l.reservationId!);
    const res = await bookingsById(ctx, ids);
    const firsts = pattern === 'departure_changed_after_payment'
      ? await prisma.payment.groupBy({ by: ['reservationId'], where: { reservationId: { in: ids } }, _min: { paymentDate: true } }).then(r => new Map(r.map(x => [x.reservationId, x._min.paymentDate])))
      : await prisma.receiptPrint.groupBy({ by: ['reservationId'], where: { reservationId: { in: ids }, propertyId: ctx.propertyId }, _min: { printedAt: true } }).then(r => new Map(r.map(x => [x.reservationId, x._min.printedAt])));
    const cases = logs.filter(x => res.has(x.l.reservationId!) && firsts.get(x.l.reservationId!) && firsts.get(x.l.reservationId!)! < x.l.createdAt).map(x => {
      const r = res.get(x.l.reservationId!)!;
      return { ...bookingRef(r), changedAt: x.l.createdAt.toISOString(), changedBy: by(x.l.userId), action: x.l.action, reason: quoted((x.l.newData as any)?.reason),
        [pattern.endsWith('payment') ? 'firstPaymentAt' : 'firstReceiptAt']: firsts.get(x.l.reservationId!)!.toISOString(),
        changes: x.changes.filter(c => /departure|nights|total|paid|refund/i.test(c.field)) };
    });
    return out(cases, pattern.endsWith('receipt') ? { note: 'Receipt prints are recorded only from 2026-12-04; earlier receipts are not known.' } : {});
  }
  if (pattern === 'cancelled_after_check_in') {
    const cancels = await auditsIn(ctx, p, ['ReservationCancelled', 'Correction:cancel-room']);
    const ids = cancels.map(c => c.reservationId!);
    const checkins = ids.length ? await prisma.auditLog.findMany({ where: { reservationId: { in: ids }, action: { in: CHECKED_IN } }, select: { reservationId: true, createdAt: true, userId: true } }) : [];
    const res = await bookingsById(ctx, ids);
    const cases = cancels.filter(c => res.has(c.reservationId!)).map(c => {
      const before: any = (c.oldData as any)?.value || {};
      const wasIn = (before.reservationRooms || []).some((r: any) => r.actualCheckIn) || before.status === 'InHouse';
      const ci = checkins.filter(x => x.reservationId === c.reservationId && x.createdAt < c.createdAt);
      if (!wasIn && !ci.length) return null;
      return { ...bookingRef(res.get(c.reservationId!)!), cancelledAt: c.createdAt.toISOString(), cancelledBy: by(c.userId), whatWasCancelled: c.action === 'ReservationCancelled' ? 'whole booking' : 'one room', reason: quoted((c.newData as any)?.reason),
        checkedInAt: ci[0]?.createdAt.toISOString() || (before.reservationRooms || []).find((r: any) => r.actualCheckIn)?.actualCheckIn || null, checkedInBy: ci[0] ? by(ci[0].userId) : 'not recorded',
        paidBeforeCancel: money(before.amountPaid), checkInUndoneFirst: !wasIn || undefined };
    }).filter(Boolean);
    return out(cases);
  }
  if (pattern === 'repeated_corrections') {
    const min = Math.max(2, Math.min(20, Number(a.minCorrections) || 3));
    const logs = await auditsIn(ctx, p, { startsWith: 'Correction:' });
    const grouped = new Map<string, typeof logs>();
    for (const l of logs) grouped.set(l.reservationId!, [...(grouped.get(l.reservationId!) || []), l]);
    const res = await bookingsById(ctx, [...grouped.keys()]);
    const cases = [...grouped.entries()].filter(([id, list]) => list.length >= min && res.has(id)).sort((x, y) => y[1].length - x[1].length).map(([id, list]) => ({
      ...bookingRef(res.get(id)!), corrections: list.length, byStaff: Object.entries(list.reduce((m: any, l) => { const n = by(l.userId); m[n] = (m[n] || 0) + 1; return m; }, {})).map(([name, count]) => ({ name, count })),
      list: list.map(l => ({ at: l.createdAt.toISOString(), action: l.action.replace('Correction:', ''), by: by(l.userId), reason: quoted((l.newData as any)?.reason, 120) })),
    }));
    return out(cases, { minimumCorrections: min });
  }
  if (pattern === 'voided_and_replaced_payments') return moneyRecords(ctx, { ...a, type: 'voided_payments' });
  if (pattern === 'payment_reduced_after_receipt') {
    const logs = (await auditsIn(ctx, p, ['Correction:correct-payment'])).filter(l => Number((l.newData as any)?.value?.result?.newAmount) < Number((l.newData as any)?.value?.result?.oldAmount));
    const ids = logs.map(l => l.reservationId!);
    const prints = ids.length ? await prisma.receiptPrint.findMany({ where: { reservationId: { in: ids }, propertyId: ctx.propertyId }, orderBy: { printedAt: 'asc' } }) : [];
    const res = await bookingsById(ctx, ids);
    const cases = logs.filter(l => res.has(l.reservationId!)).map(l => {
      const before = prints.filter(x => x.reservationId === l.reservationId && x.printedAt < l.createdAt);
      if (!before.length) return null;
      const r: any = (l.newData as any).value.result;
      const last = before[before.length - 1];
      return { ...bookingRef(res.get(l.reservationId!)!), reducedAt: l.createdAt.toISOString(), reducedBy: by(l.userId), paymentId: r.paymentId, from: money(r.oldAmount), to: money(r.newAmount), reduction: money(Number(r.newAmount) - Number(r.oldAmount)), reason: quoted((l.newData as any)?.reason),
        receiptsPrintedBefore: before.length, lastReceiptBefore: { at: last.printedAt.toISOString(), by: last.printedByName, paidShown: money(last.amountPaid), totalShown: money(last.totalAmount) } };
    }).filter(Boolean);
    return out(cases, { note: 'Receipt prints are recorded only from 2026-12-04; earlier receipts are not known.' });
  }
  if (pattern === 'price_below_hotel_rate') {
    const rooms = await prisma.reservationRoom.findMany({ where: { reservation: { propertyId: ctx.propertyId, createdAt: { gte: p.gte, lt: p.lt } }, listPricePerNight: { not: null } }, include: { reservation: { select: { reservationId: true, confirmationCode: true, guestNameSnapshot: true, staffId: true } } }, take: 2000 });
    const low = rooms.filter(r => Number(r.agreedPricePerNight) < Number(r.listPricePerNight));
    const logs = low.length ? await prisma.auditLog.findMany({ where: { reservationId: { in: low.map(r => r.reservationId) }, action: { in: ['BookingCreated', 'Correction:correct-price'] } }, select: { reservationId: true, action: true, userId: true, newData: true } }) : [];
    const cases = low.map(r => {
      const why = logs.find(l => l.reservationId === r.reservationId && l.action === 'Correction:correct-price') || logs.find(l => l.reservationId === r.reservationId);
      const nights = Math.round((r.checkOutDate.getTime() - r.checkInDate.getTime()) / DAY);
      return { ...bookingRef(r.reservation), room: r.roomNumberSnapshot, hotelPrice: money(r.listPricePerNight), agreedPrice: money(r.agreedPricePerNight), nights, discountTotal: money((Number(r.listPricePerNight) - Number(r.agreedPricePerNight)) * nights),
        setBy: why ? by(why.userId) : by(r.reservation.staffId), how: why?.action === 'Correction:correct-price' ? 'price corrected later' : 'agreed at booking', reason: quoted((why?.newData as any)?.priceReason ?? (why?.newData as any)?.reason) };
    });
    return out(cases, { totalDiscount: money(cases.reduce((s, c) => s + c.discountTotal, 0)) });
  }
  if (pattern === 'refund_soon_after_payment') {
    const refunds = await prisma.refund.findMany({ where: { propertyId: ctx.propertyId, isSimulated: false, amount: { gt: 0 }, returnedAt: { gte: p.gte, lt: p.lt } }, include: { payment: { include: { receiver: { select: { fullName: true } } } }, reservation: { select: { reservationId: true, confirmationCode: true, guestNameSnapshot: true } }, request: { select: { input: true } } } });
    const cases = refunds.filter(r => r.returnedBy && r.payment.receivedBy === r.returnedBy && r.returnedAt.getTime() - r.payment.paymentDate.getTime() <= 48 * 3600000).map(r => ({
      ...bookingRef(r.reservation), staff: r.returnedByName, paidAt: r.payment.paymentDate.toISOString(), paidAmount: money(r.payment.amount), paymentMethod: r.payment.paymentMethod, refundedAt: r.returnedAt.toISOString(), refundAmount: money(r.amount), refundMethod: r.method,
      hoursBetween: Math.round((r.returnedAt.getTime() - r.payment.paymentDate.getTime()) / 360000) / 10, reason: quoted((r.request?.input as any)?.reason) }));
    return out(cases, { rule: 'Same staff member recorded the payment and refunded it within 48 hours.' });
  }
  if (pattern === 'checkout_with_balance') {
    const logs = await auditsIn(ctx, p, ['CreditCheckoutApproved', 'Correction:credit-checkout']);
    const res = await bookingsById(ctx, logs.map(l => l.reservationId!));
    const cases = logs.filter(l => res.has(l.reservationId!)).map(l => { const r = res.get(l.reservationId!)!; return { ...bookingRef(r), at: l.createdAt.toISOString(), by: by(l.userId), reason: quoted((l.newData as any)?.reason), owedAtCheckout: money((l.newData as any)?.value?.balanceDue), stillOwedNow: Math.max(0, money(Number(r.totalAmount) - Number(r.amountPaid))) }; });
    return out(cases, { stillOwedTotal: money(cases.reduce((s, c) => s + c.stillOwedNow, 0)) });
  }
  // total_differs_from_original: bookings made in the period whose stored original total differs from today's total.
  const rows = await prisma.reservation.findMany({ where: { propertyId: ctx.propertyId, createdAt: { gte: p.gte, lt: p.lt } }, select: { reservationId: true, confirmationCode: true, guestNameSnapshot: true, totalAmount: true, originalTerms: true, createdAt: true }, take: 2000 });
  const withTerms = rows.filter(r => r.originalTerms);
  const cases = withTerms.filter(r => Math.abs(money((r.originalTerms as any).totalAmount) - money(r.totalAmount)) >= 0.01)
    .map(r => ({ ...bookingRef(r), originalTotal: money((r.originalTerms as any).totalAmount), currentTotal: money(r.totalAmount), difference: money(Number(r.totalAmount) - Number((r.originalTerms as any).totalAmount)) }));
  return out(cases, { bookingsWithoutStoredOriginal: rows.length - withTerms.length, note: rows.length - withTerms.length ? 'Bookings made before 2026-12-04 have no stored original terms and are not compared here; use booking_history for each.' : undefined });
}

// ---- Phase 2: performance, cash and attention ----------------------------------------------------------

const DEFINITIONS = {
  revenueCollected: 'paymentsReceived (completed payments in the period) minus refundsReturned (refunds returned in the period): the money the hotel kept. Same figure as Reports.',
  previousRevenue: 'The same figure for the period of equal length just before.',
  occupancyRate: 'Occupied room-nights in the period / (number of rooms x days in the period), as a percentage.',
  adr: 'Average daily rate: room revenue (agreed nightly prices for the nights falling in the period) / occupied room-nights.',
  revpar: 'Revenue per available room: room revenue / available room-nights.',
  note: 'Room revenue for ADR/RevPAR is the value of nights stayed (booked prices), not money collected. Taxes and extra charges are not part of it.',
};

async function performance(ctx: ToolCtx, from: string, to: string) {
  const [summary, categories] = await Promise.all([reportService.getFinancialSummary(ctx.propertyId, from, to), reportService.getCategoryBreakdowns(ctx.propertyId, from, to)]);
  const s: any = summary;
  const received = money((categories as any).byMethod.reduce((t: number, m: any) => t + Number(m.total), 0));
  return {
    from, to, paymentsReceived: received, refundsReturned: money(received - Number(s.currentRevenue)), revenueCollected: money(s.currentRevenue),
    previousPeriodRevenue: money(s.previousRevenue), revenueGrowthPercent: s.revenueGrowth,
    completedPaymentCount: s.totalTransactions, occupancyRatePercent: s.occupancyRate, adr: s.adr, revpar: s.revpar,
    availableRoomNights: s.totalAvailableNights, occupiedRoomNights: s.actualOccupiedNights,
    paymentsByMethodBeforeRefunds: (categories as any).byMethod.map((m: any) => ({ method: m.method, total: money(m.total), count: m.count })),
    roomRevenueByRoomType: (categories as any).byRoomType,
  };
}

async function performanceSummary(ctx: ToolCtx, a: Args) {
  const p = period(ctx, a.from, a.to);
  return { ...(await performance(ctx, p.from, p.to)), definitions: DEFINITIONS, partialPeriod: p.to >= ctx.today ? 'The period includes today, so it is not complete yet.' : undefined };
}

async function comparePeriods(ctx: ToolCtx, a: Args) {
  const one = period(ctx, a.from, a.to), two = period(ctx, a.compareFrom, a.compareTo);
  const [x, y] = await Promise.all([performance(ctx, one.from, one.to), performance(ctx, two.from, two.to)]);
  const keys = ['revenueCollected', 'paymentsReceived', 'refundsReturned', 'completedPaymentCount', 'occupancyRatePercent', 'adr', 'revpar', 'occupiedRoomNights', 'availableRoomNights'] as const;
  const differences = Object.fromEntries(keys.map(k => {
    const a1 = Number((x as any)[k]), b1 = Number((y as any)[k]);
    return [k, { period: a1, comparedWith: b1, change: money(a1 - b1), changePercent: b1 ? Math.round(((a1 - b1) / Math.abs(b1)) * 10000) / 100 : null }];
  }));
  return { period: x, comparedWith: y, differences, definitions: DEFINITIONS,
    notes: [one.to >= ctx.today ? `The first period runs to today (${ctx.today}), so it is not complete; compare with care.` : null, one.days !== two.days ? `The periods have different lengths (${one.days} and ${two.days} days).` : null].filter(Boolean) };
}

async function cashReconciliation(ctx: ToolCtx, a: Args) {
  const p = period(ctx, a.from, a.to, 92);
  const r: any = await cashReconciliationRange({ userId: ctx.userId, propertyId: ctx.propertyId }, p.from, p.to);
  return {
    from: r.from, to: r.to, totals: r.totals,
    staff: r.staff.map((s: any) => ({ name: s.name, expectedCash: s.expectedCash, countedDays: s.countedDays, countedCash: s.countedCash, expectedOnCountedDays: s.expectedOnCountedDays, differenceOnCountedDays: s.differenceOnCountedDays,
      daysWithDifference: s.days.filter((d: any) => d.difference !== null && Math.abs(d.difference) >= 0.01).map((d: any) => ({ date: d.date, expected: d.expected, counted: d.counted, difference: d.difference })),
      uncountedDays: s.uncountedDays, pendingReasons: s.days.filter((d: any) => d.pendingReason).map((d: any) => ({ date: d.date, reason: quoted(d.pendingReason) })) })),
    rules: 'Expected cash = cash payments taken - cash refunds - cash paid out, per person per hotel day, compared with that day\'s latest saved count. Days without a count are "not counted", never a shortage. Negative difference = less cash counted than expected.',
  };
}

async function attentionScan(ctx: ToolCtx, a: Args) {
  const p = period(ctx, a.from, a.to, 92);
  const args = { from: p.from, to: p.to };
  const [exceptions, refunds, voided, reducedAfterReceipt, repeated, refundSoon, cash, afterReceipt, cancelledAfterIn, lowPrices, owing] = await Promise.all([
    staffActivity(ctx, { ...args, kind: 'exceptions' }), moneyRecords(ctx, { ...args, type: 'refunds' }), moneyRecords(ctx, { ...args, type: 'voided_payments' }),
    findCases(ctx, { ...args, pattern: 'payment_reduced_after_receipt' }), findCases(ctx, { ...args, pattern: 'repeated_corrections' }), findCases(ctx, { ...args, pattern: 'refund_soon_after_payment' }),
    cashReconciliation(ctx, args), findCases(ctx, { ...args, pattern: 'departure_changed_after_receipt' }), findCases(ctx, { ...args, pattern: 'cancelled_after_check_in' }),
    findCases(ctx, { ...args, pattern: 'price_below_hotel_rate' }), findCases(ctx, { ...args, pattern: 'checkout_with_balance' }),
  ]) as any[];
  const byType: Record<string, number> = {}, byStaff: Record<string, number> = {};
  for (const e of exceptions.actions) { byType[e.attention] = (byType[e.attention] || 0) + 1; byStaff[e.by] = (byStaff[e.by] || 0) + 1; }
  const cashDiffs = cash.staff.flatMap((s: any) => s.daysWithDifference.map((d: any) => ({ name: s.name, ...d })));
  const uncounted = cash.staff.filter((s: any) => s.uncountedDays.length).map((s: any) => ({ name: s.name, days: s.uncountedDays }));
  const sections = [
    { topic: 'Cash count differences', count: cashDiffs.length, items: cashDiffs.slice(0, 20), uncountedDays: uncounted },
    { topic: 'Payments reduced after a receipt was printed', count: reducedAfterReceipt.count, items: reducedAfterReceipt.cases.slice(0, 15) },
    { topic: 'Payments voided or corrected', count: voided.count, reducedCount: voided.reduced, totalReduction: voided.totalReduction, items: voided.corrections.slice(0, 15) },
    { topic: 'Refunds recorded by the same person who took the payment, within 48 hours', count: refundSoon.count, items: refundSoon.cases.slice(0, 15) },
    { topic: 'Refunds by staff member', count: refunds.count, netRefunded: refunds.netRefunded, reversals: refunds.reversals, byStaff: refunds.byStaff },
    { topic: 'Bookings corrected 3 or more times', count: repeated.count, items: repeated.cases.slice(0, 10).map((c: any) => ({ code: c.code, link: c.link, corrections: c.corrections, byStaff: c.byStaff })) },
    { topic: 'Departure changed after a receipt was printed', count: afterReceipt.count, items: afterReceipt.cases.slice(0, 10) },
    { topic: 'Cancelled after check-in', count: cancelledAfterIn.count, items: cancelledAfterIn.cases.slice(0, 10) },
    { topic: 'Rooms sold below the hotel price', count: lowPrices.count, totalDiscount: lowPrices.totalDiscount, items: lowPrices.cases.slice(0, 10) },
    { topic: 'Checked out with money owed', count: owing.count, stillOwedTotal: owing.stillOwedTotal, items: owing.cases.slice(0, 10) },
  ];
  return {
    from: p.from, to: p.to,
    needsALook: { total: exceptions.needingAttention, byType, byStaff, cutOff: exceptions.cutOff },
    sections: sections.filter(s => s.count || (s as any).uncountedDays?.length),
    nothingFoundIn: sections.filter(s => !s.count && !(s as any).uncountedDays?.length).map(s => s.topic),
    caution: 'These are patterns worth reviewing, not proof of wrongdoing. Most have ordinary explanations (guest changed plans, typing mistake corrected). Check the reasons recorded and ask the staff member before concluding anything.',
  };
}

// ---- Tool catalogue (OpenAI-style function definitions) ---------------------------------------------------

const dateArg = (what: string) => ({ type: 'string', description: `${what} (YYYY-MM-DD, hotel calendar day). Defaults: start of this month / today.` });
export const TOOLS: Array<{ name: string; description: string; parameters: any; run: (ctx: ToolCtx, a: Args) => Promise<unknown> }> = [
  { name: 'find_bookings', description: 'Search this hotel\'s bookings by confirmation code (or its last characters), guest name or room number, optionally by status and stay dates. Use it to identify a booking before asking for its history.',
    parameters: { type: 'object', properties: { search: { type: 'string' }, status: { type: 'string', enum: ['Pending', 'Confirmed', 'InHouse', 'Completed', 'Cancelled', 'Expired', 'NoShow'] }, from: dateArg('Stays overlapping from'), to: dateArg('Stays overlapping to'), limit: { type: 'integer', minimum: 1, maximum: 25 } } }, run: findBookings },
  { name: 'booking_history', description: 'The complete, ordered lifecycle of one booking: original terms, every change with before/after values, who did it and the reason, payments (voided and replacements), refunds and reversals, extra charges, check-in/out, receipts printed (with the figures printed and what changed since), money reconciliation, and gaps in the records.',
    parameters: { type: 'object', properties: { booking: { type: 'string', description: 'Confirmation code, the end of it (4+ characters), or booking id.' } }, required: ['booking'] }, run: bookingHistory },
  { name: 'staff_list', description: 'The hotel\'s staff accounts (name, role, active). No contact details.', parameters: { type: 'object', properties: {} }, run: staffList },
  { name: 'staff_activity', description: 'What one staff member (or everyone, or "system" for automatic/online actions) did in a period, from the manager activity log: counts per action and the list, with items needing attention flagged. Max 92 days.',
    parameters: { type: 'object', properties: { staff: { type: 'string', description: 'Staff name (or part of it), staff id, "system", or omit for everyone.' }, from: dateArg('From'), to: dateArg('To'), kind: { type: 'string', enum: ['stays', 'bookings', 'money', 'corrections', 'settings', 'exceptions'] } } }, run: staffActivity },
  { name: 'money_records', description: 'Money records for a period with totals worked out: refunds (with totals per staff member), payments (by method and staff), voided_payments (payment corrections: original and new amount, who collected, who corrected, reason), cash_paid_out, extra_charges. Optional staff filter.',
    parameters: { type: 'object', properties: { type: { type: 'string', enum: ['refunds', 'payments', 'voided_payments', 'cash_paid_out', 'extra_charges'] }, from: dateArg('From'), to: dateArg('To'), staff: { type: 'string' } }, required: ['type'] }, run: moneyRecords },
  { name: 'find_cases', description: 'Bookings matching a pattern in a period: departure_changed_after_payment, departure_changed_after_receipt, cancelled_after_check_in, repeated_corrections (minCorrections, default 3), voided_and_replaced_payments, payment_reduced_after_receipt, price_below_hotel_rate, refund_soon_after_payment, checkout_with_balance, total_differs_from_original.',
    parameters: { type: 'object', properties: { pattern: { type: 'string', enum: [...PATTERNS] }, from: dateArg('From'), to: dateArg('To'), minCorrections: { type: 'integer', minimum: 2, maximum: 20 } }, required: ['pattern'] }, run: findCases },
  { name: 'performance_summary', description: 'Hotel performance for a period from the Reports service: revenue collected (payments minus refunds), comparison with the previous equal period, occupancy %, ADR, RevPAR, room-nights, payments by method, room revenue by room type, with definitions.',
    parameters: { type: 'object', properties: { from: dateArg('From'), to: dateArg('To') } }, run: performanceSummary },
  { name: 'compare_periods', description: 'Compare two periods (e.g. this month vs last month) with differences and % changes already calculated. Use for any comparison; never subtract figures yourself.',
    parameters: { type: 'object', properties: { from: dateArg('First period from'), to: dateArg('First period to'), compareFrom: dateArg('Second period from'), compareTo: dateArg('Second period to') }, required: ['from', 'to', 'compareFrom', 'compareTo'] }, run: comparePeriods },
  { name: 'cash_reconciliation', description: 'Cash counts against expected cash per staff member and day for a period (max 92 days): differences, days not counted, pending reasons.',
    parameters: { type: 'object', properties: { from: dateArg('From'), to: dateArg('To') } }, run: cashReconciliation },
  { name: 'attention_scan', description: 'Scan a period (max 92 days) for activity that deserves management attention: Needs a look items, cash differences, payments reduced after receipts, voided payments, quick refunds by the same person, refunds per staff, repeated corrections, departure changes after receipts, cancellations after check-in, discounts, checkouts with money owed.',
    parameters: { type: 'object', properties: { from: dateArg('From'), to: dateArg('To') } }, run: attentionScan },
];

/** Hotel calendar context for a session. */
export async function toolContext(userId: number, propertyId: number): Promise<ToolCtx> {
  const p = await prisma.property.findUnique({ where: { propertyId }, select: { timezone: true } });
  const timeZone = p?.timezone || 'Africa/Accra';
  return { userId, propertyId, timeZone, today: hotelDate(new Date(), timeZone) };
}
