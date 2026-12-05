import { prisma } from '../../shared/utils/prisma';
import { normalizeGhanaPhoneNumber } from '../../shared/utils/ghanaPhone';
import { createMoolreReference, isMoolreSmsConfigured, MoolreSmsError, sendMoolreSms } from './moolre-sms.service';

export type SmsEvent = 'confirmed' | 'cancelled';

export const normalizeGhanaSmsNumber = normalizeGhanaPhoneNumber;

export async function recordSimulatedSms(reservationId: string, event: SmsEvent): Promise<void> {
  try {
    const booking = await prisma.reservation.findUnique({ where: { reservationId }, select: {
      reservationId: true, propertyId: true, status: true, source: true, amountPaid: true, totalAmount: true, confirmationCode: true, guestPhoneSnapshot: true,
      checkInDate: true, checkOutDate: true,
      payments: { where: { status: 'Completed' }, select: { amount: true } },
      property: { select: { propertyName: true, timezone: true, smsSimulationEnabled: true } },
    } });
    // Payment confirmations always go out live when Moolre is configured; otherwise (and for
    // cancellations) the hotel's Guest SMS switch decides.
    const sendRegardlessOfSwitch = event === 'confirmed' && isMoolreSmsConfigured();
    if (!booking || (!booking.property.smsSimulationEnabled && !sendRegardlessOfSwitch) || booking.source !== 'Website' || booking.status !== (event === 'confirmed' ? 'Confirmed' : 'Cancelled')) return;
    if (Number(booking.totalAmount) <= 0 || Number(booking.amountPaid) + 0.01 < Number(booking.totalAmount)) return;
    const completedPayments = booking.payments.reduce((sum, payment) => sum + Number(payment.amount), 0);
    if (completedPayments + 0.01 < Number(booking.totalAmount)) return;
    const recipient = normalizeGhanaPhoneNumber(booking.guestPhoneSnapshot);
    if (!recipient) return;
    const date = (value: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: booking.property.timezone, day: 'numeric', month: 'short', year: 'numeric' }).format(value);
    const body = event === 'confirmed'
      ? `${booking.property.propertyName}: Payment of GHS ${completedPayments.toFixed(2)} received. Your booking ${booking.confirmationCode} is confirmed for ${date(booking.checkInDate)} to ${date(booking.checkOutDate)}. Keep this code for check-in.`
      : `${booking.property.propertyName}: Booking ${booking.confirmationCode} has been cancelled. If a refund is due, the hotel will follow up separately.`;
    const live = isMoolreSmsConfigured();
    const providerReference = createMoolreReference(`${event}-${reservationId}`);
    const message = await prisma.simulatedSms.create({ data: {
      propertyId: booking.propertyId, reservationId, eventKey: `${reservationId}:${event}`,
      kind: event, recipient, body, provider: live ? 'moolre' : 'simulation', providerReference,
      sendStatus: live ? 'pending' : 'simulated',
    } });
    if (!live) return;
    try {
      const accepted = await sendMoolreSms({ recipient, message: body, reference: providerReference });
      await prisma.simulatedSms.update({ where: { messageId: message.messageId }, data: {
        sendStatus: 'accepted', providerCode: accepted.providerCode, acceptedAt: new Date(), failureReason: null,
      } });
    } catch (error) {
      const moolreError = error instanceof MoolreSmsError ? error : new MoolreSmsError('SMS could not be sent.', providerReference, true);
      await prisma.simulatedSms.update({ where: { messageId: message.messageId }, data: {
        sendStatus: moolreError.ambiguous ? 'uncertain' : 'failed', providerCode: moolreError.providerCode,
        failureReason: moolreError.ambiguous ? 'Provider response uncertain' : 'Provider rejected message',
      } });
      console.error('SMS send was not accepted', { reservationId, event, reference: providerReference, ambiguous: moolreError.ambiguous });
    }
  } catch (error: any) {
    if (error?.code !== 'P2002') console.error('Could not prepare SMS', { reservationId, event, errorCode: error?.code || 'unknown' });
  }
}

// Booking confirmation for a booking made at the front desk, sent only when staff leave the option ticked.
// Logged in the hotel's SMS list (live or simulated) and the audit log; one confirmation per booking.
export async function sendStaffBookingConfirmation(reservationId: string, propertyId: number, userId: number) {
  const booking = await prisma.reservation.findFirst({ where: { reservationId, propertyId }, select: {
    reservationId: true, propertyId: true, source: true, confirmationCode: true, guestPhoneSnapshot: true,
    totalAmount: true, amountPaid: true, checkInDate: true, checkOutDate: true,
    property: { select: { propertyName: true, timezone: true } },
  } });
  if (!booking) return { status: 'not_found' as const };
  const recipient = normalizeGhanaPhoneNumber(booking.guestPhoneSnapshot);
  if (!recipient) return { status: 'no_phone' as const };
  const eventKey = `${reservationId}:staff-confirmed`;
  const existing = await prisma.simulatedSms.findUnique({ where: { eventKey } });
  if (existing) return { status: existing.sendStatus === 'failed' ? 'failed' as const : 'sent' as const, recipient, mode: existing.provider };

  const date = (value: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: booking.property.timezone, day: 'numeric', month: 'short', year: 'numeric' }).format(value);
  const total = Number(booking.totalAmount || 0);
  const paid = Number(booking.amountPaid || 0);
  const balance = Math.max(0, total - paid);
  const body = `${booking.property.propertyName}: Booking ${booking.confirmationCode} confirmed for ${date(booking.checkInDate)} to ${date(booking.checkOutDate)}. Paid GHS ${paid.toFixed(2)}`
    + (balance > 0.009 ? `, balance GHS ${balance.toFixed(2)}.` : ' (fully paid).') + ' Keep this code for check-in.';
  const live = isMoolreSmsConfigured();
  const providerReference = createMoolreReference(`staff-confirmed-${reservationId}`);
  const message = await prisma.simulatedSms.create({ data: {
    propertyId, reservationId, eventKey, kind: 'staff-confirmed', recipient, body,
    provider: live ? 'moolre' : 'simulation', providerReference, sendStatus: live ? 'pending' : 'simulated',
  } });
  let status: 'sent' | 'failed' = 'sent';
  if (live) {
    try {
      const accepted = await sendMoolreSms({ recipient, message: body, reference: providerReference });
      await prisma.simulatedSms.update({ where: { messageId: message.messageId }, data: { sendStatus: 'accepted', providerCode: accepted.providerCode, acceptedAt: new Date() } });
    } catch (error) {
      const ambiguous = error instanceof MoolreSmsError && error.ambiguous;
      await prisma.simulatedSms.update({ where: { messageId: message.messageId }, data: {
        sendStatus: ambiguous ? 'uncertain' : 'failed', providerCode: error instanceof MoolreSmsError ? error.providerCode : undefined,
        failureReason: ambiguous ? 'Provider response uncertain' : 'Provider rejected message',
      } });
      if (!ambiguous) status = 'failed';
    }
  }
  await prisma.auditLog.create({ data: {
    propertyId, userId, reservationId, entityType: 'Reservation', action: 'BookingConfirmationSmsSent',
    newData: { reservationId, recipient, provider: live ? 'moolre' : 'simulation', result: status },
  } });
  return { status, recipient, mode: live ? 'moolre' : 'simulation' };
}
