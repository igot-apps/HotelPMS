import { atProperty, auditAt } from '../../shared/utils/property-access';
import { prisma } from '../../shared/utils/prisma';
import { automaticActor, dayBounds, hotelDate } from './daily-overview.service';

// Manager's activity log: everything staff did in the hotel, newest first, from the audit trail
// plus the records that carry their own "who" (bookings created, payments received).

const MAX_DAYS = 92;
const PAGE_SIZE = 50;
const MAX_ROWS = 5000;
const DAY = 86_400_000;

export const ACTIVITY_KINDS = ['stays', 'bookings', 'money', 'corrections', 'settings', 'exceptions'] as const;
type Kind = typeof ACTIVITY_KINDS[number];

export const LABELS: Record<string, string> = {
  CheckedIn: 'Checked in', CheckedOut: 'Checked out', GuestMarkedOut: 'Guest marked out', GuestMarkedReturned: 'Guest marked back',
  DepartureVerified: 'Departure verified', RoomNoShow: 'Room marked no-show', ReservationNoShow: 'Booking marked no-show',
  ReservationCancelled: 'Booking cancelled', CreditCheckoutApproved: 'Checked out with money owed',
  'Correction:correct-date': 'Correction: departure date', 'Correction:undo-checkin': 'Correction: undo check-in',
  'Correction:undo-checkout': 'Correction: undo checkout', 'Correction:restore': 'Correction: restore booking',
  'Correction:early-arrival': 'Early arrival: dates changed and checked in', 'Correction:undo-early-arrival': 'Early arrival undone',
  'Correction:transfer': 'Correction: room move', 'Correction:correct-payment': 'Correction: payment',
  'Correction:credit-checkout': 'Correction: checkout with money owed', 'Correction:record-departure': 'Correction: record departure',
  CorrectionRequested: 'Correction requested', CorrectionRequestApproved: 'Request approved', CorrectionRequestRejected: 'Request rejected',
  RefundRequested: 'Refund requested', RefundCompleted: 'Refund paid out', RefundSimulated: 'Refund (simulation)', SimulatedRefundSettled: 'Refund simulation settled',
  CashCountRecorded: 'Cash count recorded', CashCountIssueRecorded: 'Pending cash count reported', HousekeepingStatusChanged: 'Room cleaning status changed', HousekeepingSettingChanged: 'Housekeeping setting changed',
  CleaningStarted: 'Cleaning started', CleaningReleased: 'Cleaning released', RoomIssueReported: 'Room issue reported', RoomIssueResolved: 'Room issue resolved',
  CorrectionPermissionsChanged: 'Staff permissions changed', OnlineRoomPermissionChanged: 'Online room permission changed',
  RefundSimulationSettingChanged: 'Refund simulation setting changed', SmsSimulationSettingChanged: 'SMS simulation setting changed',
  PropertyDeactivated: 'Hotel deactivated', PropertyReactivated: 'Hotel reactivated',
  WithdrawalRequested: 'Withdrawal requested', WithdrawalPaid: 'Withdrawal paid', WithdrawalFailed: 'Withdrawal failed', WithdrawalReversed: 'Withdrawal reversed', PayoutAccountChanged: 'Withdrawal number changed',
  ReservationCheckin: 'Booking checked in', ReservationCheckout: 'Booking checked out', RoomOccupantUpdated: 'Room guest details changed',
  RoomExpired: 'Room expired (guest never arrived)', OnlinePaymentHoldExpired: 'Online booking expired without payment', LatePaymentBookingConfirmed: 'Late online payment: booking confirmed',
  GuestCancelledReservation: 'Booking cancelled by the guest', BookingDetailsUpdated: 'Booking notes or source changed',
  GuestUpdated: 'Guest record changed', GuestDeactivated: 'Guest record deactivated', HotelSettingsChanged: 'Hotel settings changed',
  CashCountCorrected: 'Cash count corrected', CashCountCancelled: 'Cash count cancelled',
  RoomShownOnline: 'Room shown online', RoomHiddenOnline: 'Room hidden from online booking', PasswordChanged: 'Password changed', PropertySwitched: 'Switched hotel', PropertyAdded: 'Hotel added',
  RefundReversed: 'Refund entry reversed', PaymentMovedIn: 'Payment moved in from another booking', OverpaymentAccepted: 'More than the balance accepted', 'Correction:correct-price': 'Correction: room price', 'Correction:change-arrival': 'Correction: arrival date',
  'Correction:cancel-room': 'Correction: one room cancelled', 'Correction:add-room': 'Correction: room added', 'Correction:actual-departure': 'Correction: actual departure time',
  LateStayEntered: 'Finished stay entered late', LateArrivalEntered: 'After-midnight arrival entered',
  CashPaidOut: 'Cash paid out', CashPaidOutReversed: 'Cash paid-out reversed', ShiftNoteAdded: 'Shift note added', ShiftNoteAcknowledged: 'Shift note read',
  ChargeAdded: 'Extra charge added', ChargeReversed: 'Extra charge reversed',
  BookingCreated: 'Booking created', PaymentReceived: 'Payment received',
  ManagerAssistantAsked: 'Asked the manager assistant',
  RoomMaintenanceStarted: 'Room put in maintenance', RoomMaintenanceEnded: 'Room back from maintenance', RoomMaintenanceUpdated: 'Maintenance reason changed',
};

export const kindOf = (action: string): Kind => {
  if (action.startsWith('Correction') || action === 'CreditCheckoutApproved' || action === 'RefundReversed' || action === 'ChargeReversed') return 'corrections';
  if (['CheckedIn', 'CheckedOut', 'ReservationCheckin', 'ReservationCheckout', 'RoomOccupantUpdated', 'RoomExpired', 'LateArrivalEntered', 'LateStayEntered', 'GuestMarkedOut', 'GuestMarkedReturned', 'DepartureVerified', 'RoomNoShow', 'ReservationNoShow', 'HousekeepingStatusChanged', 'CleaningStarted', 'CleaningReleased', 'RoomIssueReported', 'RoomIssueResolved', 'RoomMaintenanceStarted', 'RoomMaintenanceEnded', 'RoomMaintenanceUpdated'].includes(action)) return 'stays';
  if (['BookingCreated', 'ReservationCancelled', 'GuestCancelledReservation', 'OnlinePaymentHoldExpired', 'LatePaymentBookingConfirmed', 'BookingDetailsUpdated', 'GuestUpdated', 'GuestDeactivated'].includes(action)) return 'bookings';
  if (action.startsWith('Refund') || action.startsWith('SimulatedRefund') || action.startsWith('Withdrawal') || action === 'PayoutAccountChanged' || action.startsWith('Cash') || action === 'PaymentReceived' || action === 'PaymentMovedIn' || action === 'OverpaymentAccepted' || action === 'ChargeAdded') return 'money';
  if (action.startsWith('ShiftNote')) return 'stays';
  return 'settings';
};

// Actions a manager should look at, with a short reason. Null for everyday work.
const LATE_UNDO_HOURS = 12;
export function exceptionOf(action: string, data: any, old?: any, at: Date = new Date()): string | null {
  const result = data?.value?.result;
  if (action === 'Correction:correct-payment') {
    if (result?.newAmount === 0) return 'Payment cancelled';
    if (Number(result?.newAmount) < Number(result?.oldAmount)) return 'Payment reduced';
    return result?.targetReservationId ? 'Payment moved to another booking' : 'Payment corrected';
  }
  if (action === 'RefundCompleted') return data?.policyException ? 'Refund against the hotel policy' : 'Refund paid out';
  if (action === 'RefundReversed') return 'Refund entry reversed';
  if (action === 'OverpaymentAccepted') return 'More than the balance accepted';
  if (action === 'ReservationCancelled' && Number(old?.value?.amountPaid || 0) > 0) return 'Cancelled after payment';
  if (action === 'Correction:cancel-room' && Number(data?.value?.result?.paidOnBooking || 0) > 0) return 'Room cancelled after payment';
  if (action === 'CreditCheckoutApproved' || action === 'Correction:credit-checkout') return 'Checked out with money owed';
  if (['Correction:undo-checkin', 'Correction:undo-checkout', 'Correction:undo-early-arrival'].includes(action)) {
    const field = action === 'Correction:undo-checkout' ? 'actualCheckOut' : 'actualCheckIn';
    const ids = result?.stayIds || [];
    const times = (old?.value?.reservationRooms || []).filter((r: any) => ids.includes(r.reservationRoomId) && r[field]).map((r: any) => Date.parse(r[field]));
    if (times.length && at.getTime() - Math.min(...times) > LATE_UNDO_HOURS * 3600000) return 'Undone long after it was recorded';
  }
  if (action === 'CashCountCorrected' || action === 'CashCountCancelled') return 'Cash count changed';
  if (action === 'CashPaidOutReversed') return 'Cash paid-out reversed';
  if (action === 'CashPaidOut') return 'Cash taken from the desk';
  if (action === 'Correction:correct-price') return 'Price changed';
  if (action === 'BookingCreated' && data?.priceReason) return 'Booked at an agreed price';
  if (action === 'ChargeReversed') return 'Extra charge reversed';
  if (action === 'LateStayEntered' || action === 'LateArrivalEntered') return 'Entered late';
  if (action === 'Correction:actual-departure') return 'Departure time changed';
  if (action === 'HotelSettingsChanged') return 'Hotel settings changed';
  return null;
}

const reservationIdOf = (data: any): string | null =>
  data?.reservationId ?? data?.value?.reservationId ?? data?.value?.reservation?.reservationId ?? data?.value?.result?.reservationId ?? null;

// A short plain-language detail for the row (the full record stays in the database).
const roomNumberOf = (data: any): string | null => data?.roomNumber ?? data?.value?.roomNumberSnapshot ?? null;
const roomIdOf = (data: any): number | null => {
  const id = data?.roomId ?? data?.value?.roomId;
  return Number.isInteger(id) ? id : null;
};

export function detailOf(action: string, data: any, roomNumber?: string | null): string {
  const parts: string[] = [];
  const reason = data?.reason ?? data?.value?.result?.reason ?? data?.value?.reason;
  if (action === 'DepartureVerified') parts.push({ present: 'Guest still in the room', departed: 'Guest has left', unlocated: 'Guest cannot be found' }[data?.result as string] || String(data?.result || ''));
  if (action === 'BookingCreated' && data?.source) parts.push(String(data.source));
  const room = roomNumberOf(data) ?? roomNumber;
  if (room) parts.push(`Room ${room}`);
  if (data?.roomNumbers?.length) parts.push(`${data.roomNumbers.length > 1 ? 'Rooms' : 'Room'} ${data.roomNumbers.join(', ')}`);
  if (data?.value?.rooms?.length) parts.push(data.value.rooms.join(', '));
  if (action.endsWith('early-arrival') && data?.value?.summary) parts.push(data.value.summary);
  const late = Number(data?.value?.lateMinutes || 0);
  if (late > 0) parts.push(`${late >= 1440 ? `${Math.floor(late / 1440)}d ` : ''}${late >= 60 ? `${Math.floor((late % 1440) / 60)}h ` : ''}${late % 60}m late`);
  if (data?.amount != null) parts.push(`GHS ${Number(data.amount).toFixed(2)}${data.method ? ` · ${data.method}` : ''}`);
  if (action === 'CashCountRecorded') parts.push(`Counted GHS ${Number(data.counted || 0).toFixed(2)} · expected GHS ${Number(data.expected || 0).toFixed(2)}`);
  if (action === 'CashCountCorrected') parts.push(`${data?.staffName || ''} · counted GHS ${Number(data.counted || 0).toFixed(2)} · expected GHS ${Number(data.expected || 0).toFixed(2)}`);
  if (action === 'Correction:correct-payment' && data?.value?.result) parts.push(`GHS ${Number(data.value.result.oldAmount || 0).toFixed(2)} to GHS ${Number(data.value.result.newAmount || 0).toFixed(2)}`);
  if (action === 'GuestUpdated' || action === 'HotelSettingsChanged') parts.push(`Changed: ${(data?.changed || []).map((f: string) => f.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()).join(', ')}`);
  if (data?.guestName && action.startsWith('Guest')) parts.push(data.guestName);
  if (data?.summary) parts.push(data.summary);
  if (action === 'PaymentMovedIn' && data?.value?.summary) parts.push(data.value.summary);
  if (data?.value?.result?.summary) parts.push(data.value.result.summary);
  if (action === 'HousekeepingStatusChanged' && data?.status) parts.push(`Now ${data.status === 'Dirty' ? 'needs cleaning' : data.status.toLowerCase()}`);
  if (action === 'CorrectionPermissionsChanged') parts.push(`Allowed: ${(data?.permissions || []).join(', ') || 'none'}`);
  if (action === 'RoomMaintenanceEnded') parts.push(`Now ${String(data?.status || 'available').toLowerCase()}${data?.endedReason ? ` · was: ${data.endedReason}` : ''}`);
  if (data?.enabled != null) parts.push(data.enabled ? 'Turned on' : 'Turned off');
  if (reason && !['No reason given', 'Normal room lifecycle transition'].includes(reason)) parts.push(`Reason: ${reason}`);
  if ((action === 'RoomIssueReported' || action === 'RoomIssueResolved') && data?.category) parts.push(`${data.category}${data.description ? `: ${data.description}` : ''}${data.roomUnsuitable ? ' · may be unsuitable for guests' : ''}`);
  if (data?.note) parts.push(`Note: ${data.note}`);
  return parts.filter(Boolean).join(' · ');
}

export async function getActivityLog(userId: number, propertyId: number, query: { from?: string; to?: string; staffId?: string; kind?: string; page?: string }) {
  const manager = await prisma.user.findFirst({ where: { userId, ...atProperty(propertyId), isActive: true }, include: { role: true, property: { select: { timezone: true } } } });
  if (!manager || manager.role.roleName !== 'Manager') throw Object.assign(new Error('Only the hotel manager can view the activity log.'), { statusCode: 403 });
  // An owner working in another property uses that property's timezone, not their home's.
  const activeProperty = !manager.propertyId || manager.propertyId === propertyId ? manager.property : await prisma.property.findUnique({ where: { propertyId }, select: { timezone: true } });
  const timeZone = activeProperty?.timezone || 'Africa/Accra';

  const isDate = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
  const today = hotelDate(new Date(), timeZone);
  const to = isDate(query.to) ? query.to! : today;
  const from = isDate(query.from) ? query.from! : new Date(Date.parse(`${to}T00:00:00Z`) - 6 * DAY).toISOString().slice(0, 10);
  if (from > to) throw Object.assign(new Error('The start date must be on or before the end date.'), { statusCode: 400 });
  if ((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY + 1 > MAX_DAYS) throw Object.assign(new Error(`Choose at most ${MAX_DAYS} days.`), { statusCode: 400 });
  const range = { gte: dayBounds(from, timeZone).gte, lt: dayBounds(to, timeZone).lt };

  // "auto": only actions done by the system or by guests online.
  const automatic = query.staffId === 'auto';
  const staffId = query.staffId && !automatic ? Number(query.staffId) : undefined;
  if (query.staffId && !automatic && !Number.isInteger(staffId)) throw Object.assign(new Error('Unknown staff member.'), { statusCode: 400 });
  const kind = (ACTIVITY_KINDS as readonly string[]).includes(query.kind || '') ? query.kind as Kind : undefined;
  const page = Math.max(1, Number(query.page) || 1);

  // Staff of this hotel (including deactivated accounts, so their past actions still show a name).
  const staff = await prisma.user.findMany({ where: atProperty(propertyId), select: { userId: true, fullName: true, isActive: true, role: { select: { roleName: true } } }, orderBy: { fullName: 'asc' } });
  const staffIds = staff.map(s => s.userId);
  const who = staffId ? [staffId].filter(id => staffIds.includes(id)) : staffIds;
  const unassigned = { userId: null, propertyId };
  const logWho = automatic ? unassigned : staffId ? { userId: { in: who }, ...auditAt(propertyId) } : { OR: [{ userId: { in: who }, ...auditAt(propertyId) }, unassigned] };
  const byWho = (field: string): any => automatic ? { [field]: null } : staffId ? { [field]: { in: who } } : { OR: [{ [field]: { in: who } }, { [field]: null }] };

  const [logs, bookings, payments] = await Promise.all([
    prisma.auditLog.findMany({ where: { createdAt: range, ...logWho }, orderBy: { createdAt: 'desc' }, take: MAX_ROWS }),
    !kind || kind === 'bookings' ? prisma.reservation.findMany({ where: { propertyId, createdAt: range, ...byWho('staffId') }, select: { reservationId: true, staffId: true, createdAt: true, source: true, totalAmount: true, platformGuestId: true }, orderBy: { createdAt: 'desc' }, take: MAX_ROWS }) : [],
    !kind || kind === 'money' ? prisma.payment.findMany({ where: { reservation: { propertyId }, paymentDate: range, ...byWho('receivedBy') }, select: { paymentId: true, reservationId: true, receivedBy: true, paymentDate: true, amount: true, paymentMethod: true, status: true, verifiedProvider: true, notes: true }, orderBy: { paymentDate: 'desc' }, take: MAX_ROWS }) : [],
  ]);

  // Older audit rows only stored the room id; look the room number up so every row says which room.
  const missingRoomIds = [...new Set(logs.filter(log => !roomNumberOf(log.newData)).map(log => roomIdOf(log.newData)).filter((id): id is number => id !== null))];
  const roomNumberById = new Map((missingRoomIds.length ? await prisma.room.findMany({ where: { roomId: { in: missingRoomIds }, propertyId }, select: { roomId: true, roomNumber: true } }) : []).map(r => [r.roomId, r.roomNumber]));
  // Bookings made since creation is audited carry the amount at booking time; older ones only have today's total.
  const auditedBookings = new Set(logs.filter(log => log.action === 'BookingCreated').map(log => reservationIdOf(log.newData)));

  type Row = { id: string; at: Date; userId: number | null; action: string; detail: string; reservationId: string | null; by?: string | null; exception?: string | null };
  let rows: Row[] = [
    ...logs.map(log => ({ id: `a${log.auditLogId}`, at: log.createdAt, userId: log.userId, action: log.action, detail: detailOf(log.action, log.newData, roomNumberById.get(roomIdOf(log.newData) as number)), reservationId: reservationIdOf(log.newData), by: log.userId === null ? automaticActor(log.action, log.newData) : null, exception: exceptionOf(log.action, log.newData, log.oldData, log.createdAt) })),
    ...bookings.filter(b => !auditedBookings.has(b.reservationId)).map(b => ({ id: `b${b.reservationId}`, at: b.createdAt, userId: b.staffId, action: 'BookingCreated', detail: `${b.source} · total now GHS ${Number(b.totalAmount || 0).toFixed(2)}`, reservationId: b.reservationId, by: b.staffId === null && b.platformGuestId ? 'Guest (online)' : null })),
    ...payments.map(p => ({ id: `p${p.paymentId}`, at: p.paymentDate, userId: p.receivedBy, action: 'PaymentReceived', detail: `GHS ${Number(p.amount).toFixed(2)} · ${p.paymentMethod}${p.status !== 'Completed' ? ` · now ${p.status.toLowerCase()}` : ''}${p.notes?.startsWith('Correction of payment #') ? ' · corrected entry' : ''}`, reservationId: p.reservationId, by: p.verifiedProvider ? `Online / ${p.verifiedProvider}` : null })),
  ];
  if (kind === 'exceptions') rows = rows.filter(row => row.exception);
  else if (kind) rows = rows.filter(row => kindOf(row.action) === kind);
  // Very busy periods are cut off: say so instead of silently leaving entries out.
  const truncated = logs.length === MAX_ROWS || bookings.length === MAX_ROWS || payments.length === MAX_ROWS;
  rows.sort((a, b) => b.at.getTime() - a.at.getTime() || b.id.localeCompare(a.id));

  const total = rows.length;
  const pageRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const resIds = [...new Set(pageRows.map(r => r.reservationId).filter(Boolean))] as string[];
  const reservations = resIds.length ? await prisma.reservation.findMany({ where: { reservationId: { in: resIds }, propertyId }, select: { reservationId: true, confirmationCode: true, guestNameSnapshot: true } }) : [];
  const resById = new Map(reservations.map(r => [r.reservationId, r]));
  const nameById = new Map(staff.map(s => [s.userId, s.fullName]));

  return {
    from, to, timeZone, truncated, maxRows: MAX_ROWS, page, pageSize: PAGE_SIZE, total, totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    staff: staff.map(s => ({ userId: s.userId, fullName: s.fullName, role: s.role.roleName, isActive: s.isActive })),
    items: pageRows.map(row => {
      const res = row.reservationId ? resById.get(row.reservationId) : undefined;
      return {
        id: row.id, at: row.at, action: row.action, label: LABELS[row.action] || row.action.replace(/([a-z])([A-Z])/g, '$1 $2'), kind: kindOf(row.action),
        staffName: row.by || (row.userId && nameById.get(row.userId)) || 'Former staff', exception: row.exception || null, detail: row.detail,
        reservationId: res?.reservationId || null, confirmationCode: res?.confirmationCode || null, guestName: res?.guestNameSnapshot || null,
      };
    }),
  };
}
