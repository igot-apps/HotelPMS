import { prisma } from '../../shared/utils/prisma';
import { automaticActor } from '../reports/daily-overview.service';
import { LABELS, detailOf, exceptionOf } from '../reports/activity-log.service';

// One booking's complete, ordered history, built from the records themselves: the booking as first
// created, every audited change (with before/after worked out here, in code), payments (including
// voided entries and their replacements), refunds and reversals, extra charges, check-in/out and
// every receipt printed. Nothing is guessed: what was not recorded is listed under `gaps`.
// Guest contact details (phone, email, ID) are never included.

const DAY = 86_400_000;
/** Receipt prints are recorded from this release on; earlier prints were never stored. */
export const RECEIPT_TRACKING_SINCE = '2026-12-04';
/** Original booking terms are stored on the booking from this release on. */
export const ORIGINAL_TERMS_SINCE = '2026-12-04';

const money = (n: unknown) => Math.round(Number(n || 0) * 100) / 100;
const dateOnly = (d: unknown) => (d ? new Date(d as any).toISOString().slice(0, 10) : null);
const nightsBetween = (a: unknown, b: unknown) => (a && b ? Math.max(0, Math.round((new Date(b as any).getTime() - new Date(a as any).getTime()) / DAY)) : null);
/** Staff-typed text (reasons, notes): kept short and marked as quoted data, never as instructions. */
export const quoted = (text: unknown, max = 300) => (typeof text === 'string' && text.trim() ? text.trim().replace(/\s+/g, ' ').slice(0, max) : null);
const fail = (message: string, statusCode = 400) => Object.assign(new Error(message), { statusCode });

export type Change = { field: string; before: string | number | null; after: string | number | null };
export type TimelineEvent = {
  at: string; kind: 'created' | 'change' | 'payment' | 'refund' | 'charge' | 'check-in' | 'check-out' | 'receipt' | 'status';
  action: string; label: string; by: string; byRole: string | null;
  summary: string; reason: string | null; changes: Change[]; amount: number | null; totalAfter: number | null;
  attention: string | null; afterFirstPayment: boolean; afterFirstReceipt: boolean;
  source: { type: 'reservation' | 'audit' | 'payment' | 'refund' | 'charge' | 'receipt' | 'room'; id: string | number };
  note?: string;
};

// ---- Before/after comparison of the booking snapshots saved in the audit trail --------------------------

const BOOKING_FIELDS: Array<[string, string, 'date' | 'money' | 'text']> = [
  ['status', 'Booking status', 'text'], ['checkInDate', 'Arrival', 'date'], ['checkOutDate', 'Departure', 'date'],
  ['totalAmount', 'Booking total (GHS)', 'money'], ['amountPaid', 'Amount paid (GHS)', 'money'],
  ['refundDue', 'Money to refund (GHS)', 'money'], ['extrasTotal', 'Extra charges (GHS)', 'money'],
];
const ROOM_FIELDS: Array<[string, string, 'date' | 'money' | 'text']> = [
  ['roomNumberSnapshot', 'room', 'text'], ['checkInDate', 'arrival', 'date'], ['checkOutDate', 'departure', 'date'],
  ['agreedPricePerNight', 'price per night (GHS)', 'money'], ['status', 'status', 'text'], ['removedAt', 'cancelled on', 'date'],
  ['earlyDeparturePenalty', 'early departure charge (GHS)', 'money'], ['actualCheckIn', 'checked in at', 'text'], ['actualCheckOut', 'checked out at', 'text'],
  ['occupantName', 'guest in room', 'text'],
];
const fmt = (v: unknown, type: 'date' | 'money' | 'text') => v === undefined || v === null || v === '' ? null : type === 'date' ? dateOnly(v) : type === 'money' ? money(v) : String(v);
const isBooking = (v: any) => v && typeof v === 'object' && ('totalAmount' in v || 'reservationRooms' in v);
const isStay = (v: any) => v && typeof v === 'object' && 'reservationRoomId' in v;

function roomDiff(before: any, after: any, label: string): Change[] {
  const out: Change[] = [];
  for (const [key, name, type] of ROOM_FIELDS) {
    if (!(key in (after || {})) && !(key in (before || {}))) continue;
    if (!(key in (after || {}))) continue; // partial "after": compare only what it states
    const a = fmt(before?.[key], type), b = fmt(after?.[key], type);
    if (a !== b) out.push({ field: `${label} ${name}`, before: a, after: b });
  }
  if (before && after && ('checkInDate' in after || 'checkOutDate' in after)) {
    const n1 = nightsBetween(before.checkInDate, before.checkOutDate), n2 = nightsBetween(after.checkInDate ?? before.checkInDate, after.checkOutDate ?? before.checkOutDate);
    if (n1 !== n2) out.push({ field: `${label} nights`, before: n1, after: n2 });
  }
  return out;
}

/** Field-by-field differences between two snapshots of a booking or of one room stay. */
export function snapshotDiff(before: any, after: any): Change[] {
  if (!before || !after || typeof after !== 'object') return [];
  const changes: Change[] = [];
  if (isStay(before) || isStay(after)) return roomDiff(before, after, `Room ${after.roomNumberSnapshot || before?.roomNumberSnapshot || ''}`.trim());
  for (const [key, name, type] of BOOKING_FIELDS) {
    if (!(key in after)) continue;
    const a = fmt(before[key], type), b = fmt(after[key], type);
    if (a !== b) changes.push({ field: name, before: a, after: b });
  }
  if (Array.isArray(before.reservationRooms) && Array.isArray(after.reservationRooms)) {
    const old = new Map<number, any>(before.reservationRooms.map((r: any) => [r.reservationRoomId, r]));
    for (const room of after.reservationRooms) {
      const was = old.get(room.reservationRoomId);
      if (!was) { changes.push({ field: `Room ${room.roomNumberSnapshot || ''} added`.replace('  ', ' '), before: null, after: `${dateOnly(room.checkInDate)} to ${dateOnly(room.checkOutDate)} at GHS ${money(room.agreedPricePerNight).toFixed(2)}` }); continue; }
      changes.push(...roomDiff(was, room, `Room ${was.roomNumberSnapshot || room.roomNumberSnapshot || ''}`.trim()));
    }
  }
  return changes;
}

const bookingSnapshots = (log: { oldData: any; newData: any }) => {
  // Most actions keep { value: snapshot }; extra charges keep the totals at the top level.
  const od: any = log.oldData || {}, top: any = log.newData || {};
  const before = od.value ?? ('totalAmount' in od ? od : undefined);
  const nd = top.value;
  const after = nd?.reservation ?? nd ?? ('totalAmount' in top ? { totalAmount: top.totalAmount } : undefined);
  return { before, after };
};

// ---- Finding a booking --------------------------------------------------------------------------------

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A booking of this hotel by its id, its confirmation code, or the end of its code (at least 4 characters). */
export async function findBookingId(propertyId: number, reference: unknown): Promise<string> {
  const ref = typeof reference === 'string' ? reference.trim().replace(/^#/, '') : '';
  if (!ref || ref.length > 64) throw fail('Give a booking code.');
  if (UUID.test(ref)) {
    const r = await prisma.reservation.findFirst({ where: { reservationId: ref, propertyId }, select: { reservationId: true } });
    if (r) return r.reservationId;
  }
  const exact = await prisma.reservation.findFirst({ where: { propertyId, confirmationCode: { equals: ref, mode: 'insensitive' } }, select: { reservationId: true } });
  if (exact) return exact.reservationId;
  if (ref.length >= 4) {
    const partial = await prisma.reservation.findMany({ where: { propertyId, confirmationCode: { endsWith: ref, mode: 'insensitive' } }, select: { reservationId: true, confirmationCode: true }, take: 3 });
    if (partial.length === 1) return partial[0].reservationId;
    if (partial.length > 1) throw fail(`More than one booking ends with "${ref}": ${partial.map(p => p.confirmationCode).join(', ')}. Give the full code.`, 409);
  }
  throw fail(`No booking with code "${ref}" was found in this hotel.`, 404);
}

// ---- The timeline -------------------------------------------------------------------------------------

const CHECK_ACTIONS = ['CheckedIn', 'CheckedOut', 'ReservationCheckin', 'ReservationCheckout', 'CreditCheckoutApproved', 'LateStayEntered', 'LateArrivalEntered', 'Correction:early-arrival'];

export async function bookingTimeline(propertyId: number, reference: unknown) {
  const reservationId = await findBookingId(propertyId, reference);
  const res = await prisma.reservation.findFirst({ where: { reservationId, propertyId }, include: {
    property: { select: { timezone: true, isNonRefundable: true } },
    staff: { select: { fullName: true } },
    reservationRooms: { orderBy: { reservationRoomId: 'asc' }, include: { room: { select: { roomNumber: true } } } },
    payments: { orderBy: [{ paymentDate: 'asc' }, { paymentId: 'asc' }], include: { receiver: { select: { fullName: true } } } },
    refunds: { orderBy: [{ returnedAt: 'asc' }, { refundId: 'asc' }], include: { request: { select: { input: true } } } },
    charges: { orderBy: { chargeId: 'asc' } },
    receiptPrints: { orderBy: { copyNumber: 'asc' } },
  } });
  if (!res) throw fail('Reservation not found for this hotel.', 404);
  const audits = await prisma.auditLog.findMany({ where: { reservationId }, orderBy: [{ createdAt: 'asc' }, { auditLogId: 'asc' }] });

  const userIds = [...new Set([...audits.map(a => a.userId), res.staffId].filter((x): x is number => Number.isInteger(x)))];
  const users = new Map((userIds.length ? await prisma.user.findMany({ where: { userId: { in: userIds } }, select: { userId: true, fullName: true, role: { select: { roleName: true } } } }) : []).map(u => [u.userId, u]));
  const who = (userId: number | null | undefined, fallback: string) => (userId ? users.get(userId)?.fullName || 'Former staff' : fallback);
  const roleOf = (userId: number | null | undefined) => (userId ? users.get(userId)?.role.roleName || null : null);

  const firstPaymentAt = res.payments.length ? Math.min(...res.payments.map(p => p.paymentDate.getTime())) : null;
  const firstReceiptAt = res.receiptPrints[0]?.printedAt.getTime() ?? null;
  const gaps: string[] = [];

  const events: TimelineEvent[] = [];
  const push = (e: Omit<TimelineEvent, 'afterFirstPayment' | 'afterFirstReceipt' | 'attention' | 'changes' | 'reason' | 'amount' | 'totalAfter' | 'byRole'> & Partial<TimelineEvent>) => {
    const t = new Date(e.at).getTime();
    events.push({ changes: [], reason: null, amount: null, totalAfter: null, attention: null, byRole: null, ...e,
      afterFirstPayment: firstPaymentAt !== null && t > firstPaymentAt, afterFirstReceipt: firstReceiptAt !== null && t > firstReceiptAt });
  };

  // 1. The booking as first created.
  const created = audits.find(a => a.action === 'BookingCreated');
  const createdData = (created?.newData as any) || {};
  const original = originalBooking(res, audits);
  push({
    at: res.createdAt.toISOString(), kind: 'created', action: 'BookingCreated', label: 'Booking created',
    by: res.staffId ? who(res.staffId, 'Staff') : res.source === 'Website' ? 'Guest (online)' : 'Unknown', byRole: roleOf(res.staffId),
    summary: original.terms ? `${original.terms.source || res.source} booking, ${original.terms.checkInDate} to ${original.terms.checkOutDate} (${original.terms.nights} night${original.terms.nights === 1 ? '' : 's'}), ${original.terms.rooms?.length ? `room ${original.terms.rooms.map((r: any) => r.roomNumber).filter(Boolean).join(', ')}, ` : ''}total GHS ${money(original.terms.totalAmount).toFixed(2)}${original.source === 'recorded at booking' ? '' : ' (original figures: ' + original.source + ')'}` : `${res.source} booking; original terms not recorded`,
    reason: quoted(createdData.priceReason), amount: original.terms ? money(original.terms.totalAmount) : null, totalAfter: original.terms ? money(original.terms.totalAmount) : null,
    attention: createdData.priceReason ? 'Booked at an agreed price' : null,
    source: { type: 'reservation', id: res.reservationId },
  });

  // 2. Every audited action except the creation row (already merged above).
  const auditedStays = new Set<string>();
  for (const log of audits) {
    if (log.action === 'BookingCreated') continue;
    const nd: any = log.newData || {}, od: any = log.oldData || {};
    const { before, after } = bookingSnapshots(log);
    const changes = snapshotDiff(before, after);
    const stayId = nd?.value?.reservationRoomId ?? od?.value?.reservationRoomId;
    if (CHECK_ACTIONS.includes(log.action)) {
      if (stayId) auditedStays.add(`${stayId}:${log.action === 'CheckedOut' || log.action === 'ReservationCheckout' || log.action === 'CreditCheckoutApproved' || log.action === 'LateStayEntered' ? 'out' : 'in'}`);
      if (log.action === 'ReservationCheckin' || log.action === 'Correction:early-arrival' || log.action === 'LateArrivalEntered') for (const r of res.reservationRooms) auditedStays.add(`${r.reservationRoomId}:in`);
      if (log.action === 'ReservationCheckout' || log.action === 'LateStayEntered') for (const r of res.reservationRooms) { auditedStays.add(`${r.reservationRoomId}:out`); auditedStays.add(`${r.reservationRoomId}:in`); }
    }
    const reason = quoted(nd.reason ?? nd?.value?.result?.reason ?? nd?.value?.reason);
    const kind: TimelineEvent['kind'] = /CheckedIn|Checkin|early-arrival|LateArrival/i.test(log.action) ? 'check-in' : /CheckedOut|Checkout|LateStay/i.test(log.action) ? 'check-out'
      : log.action === 'ReservationCancelled' || log.action === 'RoomExpired' || log.action.startsWith('Guest') ? 'status'
      : log.action.startsWith('Refund') ? 'refund' : log.action.startsWith('Charge') ? 'charge' : log.action === 'PaymentMovedIn' || log.action === 'OverpaymentAccepted' ? 'payment' : 'change';
    const totalChange = changes.find(c => c.field === 'Booking total (GHS)');
    push({
      at: log.createdAt.toISOString(), kind, action: log.action, label: LABELS[log.action] || log.action.replace(/([a-z])([A-Z])/g, '$1 $2'),
      by: log.userId ? who(log.userId, 'Staff') : automaticActor(log.action, nd) || 'System', byRole: roleOf(log.userId),
      summary: detailOf(log.action, nd).replace(/ · Reason: .*$/, '') || (changes.length ? changes.map(c => `${c.field}: ${c.before ?? '—'} → ${c.after ?? '—'}`).join('; ') : ''),
      reason: reason && !['Normal room lifecycle transition', 'No reason given'].includes(reason) ? reason : null,
      changes, totalAfter: totalChange ? Number(totalChange.after) : null,
      attention: exceptionOf(log.action, nd, od, log.createdAt),
      source: { type: 'audit', id: log.auditLogId },
    });
  }

  // 3. Payments: every entry, including voided ones and the corrected entries that replaced them.
  const byId = new Map(res.payments.map(p => [p.paymentId, p]));
  for (const p of res.payments) {
    const replacedBy = res.payments.find(q => q.replacesPaymentId === p.paymentId);
    const parts = [`GHS ${money(p.amount).toFixed(2)} ${p.paymentMethod}`];
    if (p.verifiedProvider) parts.push(`confirmed online by ${p.verifiedProvider}`);
    if (p.replacesPaymentId) { const old = byId.get(p.replacesPaymentId); parts.push(`replaces payment #${p.replacesPaymentId}${old ? ` (GHS ${money(old.amount).toFixed(2)} ${old.paymentMethod})` : ''}`); }
    if (p.status !== 'Completed') parts.push(`now ${p.status.toLowerCase()}${replacedBy ? `, replaced by payment #${replacedBy.paymentId}` : ''}`);
    const late = p.createdAt.getTime() - p.paymentDate.getTime() > 60 * 60 * 1000;
    push({
      at: p.paymentDate.toISOString(), kind: 'payment', action: p.replacesPaymentId ? 'PaymentReplacement' : 'PaymentReceived', label: p.replacesPaymentId ? 'Corrected payment entry' : 'Payment recorded',
      by: p.verifiedProvider ? `Online / ${p.verifiedProvider}` : p.receiver?.fullName || (p.receivedBy ? 'Former staff' : 'Unknown'),
      summary: parts.join(' · '), amount: money(p.amount), reason: quoted(p.notes),
      attention: p.status === 'Voided' ? 'Payment voided' : null, source: { type: 'payment', id: p.paymentId },
      ...(late ? { note: `Entered on ${p.createdAt.toISOString()} for ${dateOnly(p.paymentDate)}` } : {}),
    });
  }

  // 4. Refunds and refund reversals (negative entries).
  for (const r of res.refunds) {
    const reversal = Number(r.amount) < 0 || r.reversesRefundId !== null;
    const input: any = r.request?.input || {};
    push({
      at: r.returnedAt.toISOString(), kind: 'refund', action: reversal ? 'RefundReversal' : 'Refund', label: reversal ? 'Refund entry reversed' : r.isSimulated ? 'Refund (simulation, no real money)' : 'Refund paid out',
      by: r.returnedByName || 'Unknown', summary: `GHS ${money(Math.abs(Number(r.amount))).toFixed(2)} ${r.method}${reversal && r.reversesRefundId ? ` · reverses refund #${r.reversesRefundId}` : ''} · from payment #${r.paymentId}`,
      amount: money(r.amount), reason: quoted(input.reason), attention: reversal ? 'Refund entry reversed' : input.policyException ? 'Refund against the hotel policy' : 'Refund paid out',
      source: { type: 'refund', id: r.refundId },
    });
  }

  // 5. Extra charges and their reversals (only when the audit trail did not already describe them).
  const auditedCharges = new Set(audits.filter(a => a.action.startsWith('Charge')).map(a => (a.newData as any)?.chargeId ?? (a.newData as any)?.value?.chargeId).filter(Boolean));
  for (const c of res.charges) {
    if (auditedCharges.has(c.chargeId)) continue;
    const reversal = c.reversesChargeId !== null;
    push({
      at: c.createdAt.toISOString(), kind: 'charge', action: reversal ? 'ChargeReversed' : 'ChargeAdded', label: reversal ? 'Extra charge reversed' : 'Extra charge added',
      by: c.recordedByName, summary: `${quoted(c.description, 120)}: GHS ${money(c.amount).toFixed(2)}${c.roomNumber ? ` · Room ${c.roomNumber}` : ''}`, amount: money(c.amount),
      reason: quoted(c.reason), attention: reversal ? 'Extra charge reversed' : null, source: { type: 'charge', id: c.chargeId },
    });
  }

  // 6. Check-in / check-out times on the room records that no audit row describes (older bookings).
  for (const r of res.reservationRooms) {
    const label = `Room ${r.room?.roomNumber || r.roomNumberSnapshot || ''}`.trim();
    if (r.actualCheckIn && !auditedStays.has(`${r.reservationRoomId}:in`)) push({ at: r.actualCheckIn.toISOString(), kind: 'check-in', action: 'RoomRecordCheckIn', label: 'Checked in', by: 'Not recorded', summary: `${label} (time from the room record; who did it was not recorded)`, source: { type: 'room', id: r.reservationRoomId } });
    if (r.actualCheckOut && !auditedStays.has(`${r.reservationRoomId}:out`)) push({ at: r.actualCheckOut.toISOString(), kind: 'check-out', action: 'RoomRecordCheckOut', label: 'Checked out', by: 'Not recorded', summary: `${label} (time from the room record; who did it was not recorded)`, source: { type: 'room', id: r.reservationRoomId } });
  }

  // 7. Receipts printed, with the figures exactly as printed.
  for (const p of res.receiptPrints) {
    push({
      at: p.printedAt.toISOString(), kind: 'receipt', action: p.copyNumber === 1 ? 'ReceiptPrinted' : 'ReceiptReprinted', label: p.copyNumber === 1 ? 'Receipt printed (original)' : `Receipt reprinted (copy ${p.copyNumber})`,
      by: p.printedByName, summary: `${p.format} receipt showing total GHS ${money(p.totalAmount).toFixed(2)}, paid GHS ${money(p.amountPaid).toFixed(2)}, balance GHS ${money(p.balanceDue).toFixed(2)}, ${(p.snapshot as any)?.checkInDate} to ${(p.snapshot as any)?.departureDate} (${(p.snapshot as any)?.nights} nights)`,
      amount: money(p.totalAmount), source: { type: 'receipt', id: p.receiptPrintId },
    });
  }

  events.sort((a, b) => a.at.localeCompare(b.at) || order(a.kind) - order(b.kind));

  // ---- Summaries worked out from the records --------------------------------------------------------
  const completed = res.payments.filter(p => p.status === 'Completed');
  const paid = money(completed.reduce((s, p) => s + Number(p.amount), 0));
  const refunded = money(res.refunds.filter(r => !r.isSimulated).reduce((s, r) => s + Number(r.amount), 0));
  const current = currentTerms(res);
  const receipts = res.receiptPrints.map(p => {
    const snap: any = p.snapshot || {};
    const later = events.filter(e => e.at > p.printedAt.toISOString() && e.kind !== 'receipt');
    const differences: Change[] = [];
    const cmp = (field: string, then: unknown, now: unknown) => { if (String(then ?? '') !== String(now ?? '')) differences.push({ field, before: then as any, after: now as any }); };
    cmp('Booking total (GHS)', money(p.totalAmount), current.totalAmount); cmp('Amount paid (GHS)', money(p.amountPaid), current.amountPaid);
    cmp('Balance due (GHS)', money(p.balanceDue), current.balanceDue); cmp('Departure', snap.departureDate, current.departureDate); cmp('Nights', snap.nights, current.nights); cmp('Status', p.status, res.status);
    return { copyNumber: p.copyNumber, original: p.copyNumber === 1, format: p.format, printedAt: p.printedAt.toISOString(), printedBy: p.printedByName,
      printed: { status: p.status, totalAmount: money(p.totalAmount), amountPaid: money(p.amountPaid), balanceDue: money(p.balanceDue), checkInDate: snap.checkInDate, departureDate: snap.departureDate, nights: snap.nights,
        rooms: (snap.rooms || []).map((r: any) => ({ roomNumber: r.roomNumber, nights: r.nights, rate: r.rate, amount: r.amount, cancelled: r.cancelled })) },
      differencesFromNow: differences, changesSincePrint: later.map(e => ({ at: e.at, label: e.label, by: e.by, summary: e.summary })) };
  });

  // Why the money differs from the original booking: every recorded change to the total, and what is left unexplained.
  const totalChanges = events.filter(e => e.kind !== 'created' && e.changes.some(c => c.field === 'Booking total (GHS)')).map(e => {
    const c = e.changes.find(x => x.field === 'Booking total (GHS)')!;
    return { at: e.at, label: e.label, by: e.by, reason: e.reason, before: Number(c.before), after: Number(c.after), difference: money(Number(c.after) - Number(c.before)) };
  });
  const originalTotal = original.terms ? money(original.terms.totalAmount) : null;
  const explained = money(totalChanges.reduce((s, c) => s + c.difference, 0));
  const unexplained = originalTotal === null ? null : money(current.totalAmount - originalTotal - explained);

  if (original.source !== 'recorded at booking') gaps.push(original.note);
  if (!res.receiptPrints.length) gaps.push(res.createdAt.toISOString().slice(0, 10) < RECEIPT_TRACKING_SINCE
    ? `No receipt print is recorded. Receipt prints have only been recorded since ${RECEIPT_TRACKING_SINCE}; any receipt printed earlier for this booking is not known.`
    : 'No receipt has been printed for this booking.');
  else if (res.createdAt.toISOString().slice(0, 10) < RECEIPT_TRACKING_SINCE) gaps.push(`Receipt prints are recorded only since ${RECEIPT_TRACKING_SINCE}; receipts printed before then are not known, so the first recorded receipt may not be the first one the guest received.`);
  if (unexplained !== null && Math.abs(unexplained) >= 0.01) gaps.push(`GHS ${unexplained.toFixed(2)} of the difference between the original and current total is not explained by any recorded change (it may come from changes made before every change was audited, or from tax/rounding).`);
  if (Math.abs(money(paid - refunded) - money(res.amountPaid)) >= 0.01) gaps.push(`The booking's stored "amount paid" (GHS ${money(res.amountPaid).toFixed(2)}) differs from completed payments minus refunds (GHS ${money(paid - refunded).toFixed(2)}).`);
  if (audits.some(a => a.userId && !users.get(a.userId))) gaps.push('Some actions were done by staff accounts that no longer exist; they show as "Former staff".');

  return {
    reservationId: res.reservationId, confirmationCode: res.confirmationCode, link: `/bookings/${res.reservationId}`,
    guestName: res.guestNameSnapshot || null, source: res.source, status: res.status, createdAt: res.createdAt.toISOString(), createdBy: res.staffId ? who(res.staffId, 'Staff') : res.source === 'Website' ? 'Guest (online)' : 'Unknown',
    enteredLate: res.enteredLate, hotelTimeZone: res.property.timezone || 'Africa/Accra',
    original: { source: original.source, terms: original.terms },
    current,
    money: {
      originalTotal, currentTotal: current.totalAmount, recordedTotalChanges: totalChanges, explainedByChanges: explained, unexplained,
      paymentsCompleted: paid, paymentsVoided: res.payments.filter(p => p.status === 'Voided').map(p => ({ paymentId: p.paymentId, amount: money(p.amount), method: p.paymentMethod, replacedBy: res.payments.find(q => q.replacesPaymentId === p.paymentId)?.paymentId ?? null })),
      refundsNet: refunded, amountPaidStored: money(res.amountPaid), balanceDue: current.balanceDue, refundDue: money(res.refundDue), extrasTotal: money(res.extrasTotal),
    },
    receipts, events, gaps,
    counts: { events: events.length, corrections: audits.filter(a => a.action.startsWith('Correction:')).length, payments: res.payments.length, refunds: res.refunds.length, receipts: res.receiptPrints.length },
  };
}

const order = (k: TimelineEvent['kind']) => ['created', 'check-in', 'payment', 'charge', 'change', 'status', 'refund', 'receipt', 'check-out'].indexOf(k);

function currentTerms(res: any) {
  const active = res.reservationRooms.filter((r: any) => !r.removedAt);
  const departure = active.reduce((m: Date, r: any) => (r.checkOutDate > m ? r.checkOutDate : m), res.checkOutDate);
  const closed = ['Cancelled', 'NoShow', 'Expired'].includes(res.status);
  return {
    checkInDate: dateOnly(res.checkInDate), departureDate: dateOnly(departure),
    nights: active.reduce((m: number, r: any) => Math.max(m, nightsBetween(r.checkInDate, r.checkOutDate) || 0), 0),
    rooms: res.reservationRooms.map((r: any) => ({ roomNumber: r.room?.roomNumber || r.roomNumberSnapshot, roomType: r.roomTypeNameSnapshot, checkInDate: dateOnly(r.checkInDate), checkOutDate: dateOnly(r.checkOutDate),
      originalCheckInDate: dateOnly(r.originalCheckInDate), nights: nightsBetween(r.checkInDate, r.checkOutDate), agreedPricePerNight: money(r.agreedPricePerNight), listPricePerNight: r.listPricePerNight == null ? null : money(r.listPricePerNight),
      status: r.status, cancelled: Boolean(r.removedAt), earlyDepartureCharge: money(r.earlyDeparturePenalty), actualCheckIn: r.actualCheckIn?.toISOString() || null, actualCheckOut: r.actualCheckOut?.toISOString() || null })),
    totalAmount: money(res.totalAmount), amountPaid: money(res.amountPaid), balanceDue: closed ? 0 : Math.max(0, money(Number(res.totalAmount) - Number(res.amountPaid))),
  };
}

/**
 * The booking's original terms and where they come from. In order of reliability: stored when the booking was made;
 * the earliest audited "before" snapshot; the booking-created audit (amount and rooms only); the current record when no
 * change was ever recorded. Each fallback says what it may miss.
 */
export function originalBooking(res: any, audits: Array<{ action: string; oldData: any; newData: any; createdAt: Date }>) {
  if (res.originalTerms) return { source: 'recorded at booking', terms: res.originalTerms as any, note: '' };
  const createdAudit = audits.find(a => a.action === 'BookingCreated');
  const firstSnapshot = audits.find(a => isBooking((a.oldData as any)?.value) && Array.isArray((a.oldData as any).value.reservationRooms));
  if (firstSnapshot) {
    const b = (firstSnapshot.oldData as any).value;
    const rooms = b.reservationRooms.map((r: any) => ({ roomNumber: r.roomNumberSnapshot, roomType: r.roomTypeNameSnapshot, agreedPricePerNight: money(r.agreedPricePerNight), listPricePerNight: r.listPricePerNight == null ? null : money(r.listPricePerNight), nights: nightsBetween(r.checkInDate, r.checkOutDate) }));
    const createdAmount = createdAudit ? (createdAudit.newData as any)?.amount : undefined;
    const terms = { source: res.source, checkInDate: dateOnly(b.checkInDate), checkOutDate: dateOnly(b.checkOutDate), nights: nightsBetween(b.checkInDate, b.checkOutDate), rooms, totalAmount: createdAmount ?? money(b.totalAmount) };
    return { source: `reconstructed from the record saved before the first change on ${firstSnapshot.createdAt.toISOString().slice(0, 10)}`, terms,
      note: `This booking was made before original terms were stored (${ORIGINAL_TERMS_SINCE}). The original dates and rooms are taken from the record saved just before the first audited change on ${firstSnapshot.createdAt.toISOString().slice(0, 10)}${createdAmount !== undefined ? ', and the original total from the booking-created entry' : ''}. Any change made before that without an audit entry would not be visible.` };
  }
  if (createdAudit) {
    const d: any = createdAudit.newData || {};
    const changed = audits.some(a => a.action.startsWith('Correction:') || a.action === 'PaymentMovedIn');
    return { source: 'booking-created entry (amount and rooms only)', terms: { source: d.source || res.source, totalAmount: money(d.amount), rooms: (d.roomNumbers || []).map((n: string) => ({ roomNumber: n })), checkInDate: changed ? null : dateOnly(res.checkInDate), checkOutDate: changed ? null : dateOnly(res.checkOutDate), nights: changed ? null : nightsBetween(res.checkInDate, res.checkOutDate) },
      note: 'The original total and rooms come from the booking-created entry; the original dates were not stored separately.' };
  }
  const anyChange = audits.some(a => a.action.startsWith('Correction:') || a.action === 'BookingDetailsUpdated');
  if (!anyChange) {
    const c = currentTerms(res);
    return { source: 'current record (no recorded changes)', terms: { source: res.source, checkInDate: c.checkInDate, checkOutDate: c.departureDate, nights: c.nights, rooms: c.rooms.map((r: any) => ({ roomNumber: r.roomNumber, agreedPricePerNight: r.agreedPricePerNight, nights: r.nights })), totalAmount: c.totalAmount },
      note: `This booking was made before original terms were stored (${ORIGINAL_TERMS_SINCE}) and no change to it is recorded, so the original terms are assumed to be the current ones. This cannot be fully confirmed.` };
  }
  return { source: 'not recorded', terms: null, note: `The original terms of this booking were not recorded (it was made before ${ORIGINAL_TERMS_SINCE} and its first change has no saved "before" record).` };
}
