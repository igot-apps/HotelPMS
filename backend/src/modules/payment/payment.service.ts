import * as paymentRepository from './payment.repository';
import { findReservationById, updateReservationFinancials } from '../reservation/reservation.repository';
import { prisma } from '../../shared/utils/prisma';
import { netPaid, refundState } from '../reservation/refund.service';

export const recordPayment = async (data: any) => {
  const amount = Number(data.amount);
  if (typeof data.reservationId !== 'string' || !Number.isFinite(amount) || amount <= 0 || Math.round(amount * 100) / 100 !== amount) throw new Error('A reservation and positive payment amount with at most two decimal places are required.');
  if (typeof data.paymentMethod !== 'string' || !data.paymentMethod.trim()) throw new Error('Payment method is required.');
  // Money taken at the desk. Online (Moolre) payments are recorded automatically once verified, never by hand.
  if (!['Cash', 'Card', 'MobileMoney'].includes(data.paymentMethod.trim())) throw new Error('Choose Cash, Card or Mobile Money. Online payments are recorded automatically when Moolre confirms them.');
  return prisma.$transaction(async tx => {
    const locked = await tx.$queryRaw<any[]>`SELECT "reservationId" FROM reservations WHERE "reservationId" = ${data.reservationId} FOR UPDATE`;
    if (!locked.length) throw new Error('Reservation not found.');
    const reservation = await tx.reservation.findUniqueOrThrow({ where: { reservationId: data.reservationId } });
    if (reservation.status === 'Cancelled') throw new Error('Cannot record payment for a cancelled reservation.');
    if (reservation.status === 'NoShow' || reservation.status === 'Expired') throw new Error('This booking has expired and cannot take payments. Create a new booking for the guest.');
    const paid = await netPaid(tx, data.reservationId);
    if (Math.abs(paid - Number(reservation.amountPaid)) > 0.01) throw new Error('Payment history and balance differ. Reconcile before adding a payment.');
    const excess = Math.round((paid + amount - Math.max(Number(reservation.totalAmount), 0)) * 100) / 100;
    if (reservation.totalAmount === null) throw new Error('The booking total must be set before taking a payment.');
    if (excess > 0.001 && data.overpaymentConfirmed !== true) throw Object.assign(new Error(`Payment amount exceeds the outstanding balance by GHS ${excess.toFixed(2)}. Confirm if the guest really paid this much; the extra becomes money to refund.`), { statusCode: 409, code: 'OVERPAYMENT', details: { excess } });
    // The same amount and method a moment ago is usually a double entry: ask once, never refuse.
    const twin = data.duplicateConfirmed === true ? null : await tx.payment.findFirst({ where: { reservationId: data.reservationId, status: 'Completed', amount, paymentMethod: data.paymentMethod.trim(), verifiedProvider: null, createdAt: { gte: new Date(Date.now() - 10 * 60000) } }, orderBy: { createdAt: 'desc' }, include: { receiver: { select: { fullName: true } } } });
    if (twin) throw Object.assign(new Error(`GHS ${amount.toFixed(2)} by ${data.paymentMethod.trim()} was already recorded on this booking ${Math.max(1, Math.round((Date.now() - twin.createdAt.getTime()) / 60000))} minute(s) ago by ${twin.receiver?.fullName || 'staff'}. Record it again only if the guest paid twice.`), { statusCode: 409, code: 'DUPLICATE_PAYMENT', details: { paymentId: twin.paymentId } });
    const payment = await tx.payment.create({ data: { reservationId: data.reservationId, propertyId: reservation.propertyId, amount, paymentMethod: data.paymentMethod.trim(), receivedBy: data.receivedBy, status: 'Completed', gatewayReference: data.gatewayReference || null, notes: data.notes || null } });
    await tx.reservation.update({ where: { reservationId: data.reservationId }, data: { amountPaid: Math.round((paid + amount) * 100) / 100 } });
    // Audit of the unusual cases only; every payment already shows who received it.
    if (excess > 0.001) {
      const now = await tx.reservation.findUniqueOrThrow({ where: { reservationId: data.reservationId }, include: { payments: true, refunds: true } });
      await tx.reservation.update({ where: { reservationId: data.reservationId }, data: await refundState(tx, now, reservation.propertyId) });
      await tx.auditLog.create({ data: { propertyId: reservation.propertyId, userId: data.receivedBy ?? null, entityType: 'Reservation', action: 'OverpaymentAccepted', newData: { reservationId: data.reservationId, paymentId: payment.paymentId, amount, method: payment.paymentMethod, excess, summary: `GHS ${excess.toFixed(2)} more than the booking total` } } });
    } else if (Number(reservation.refundDue) > 0) {
      const now = await tx.reservation.findUniqueOrThrow({ where: { reservationId: data.reservationId }, include: { payments: true, refunds: true } });
      await tx.reservation.update({ where: { reservationId: data.reservationId }, data: await refundState(tx, now, reservation.propertyId) });
    }
    return payment;
  });
};

export const getPayments = async (
  propertyId: number,
  filters: {
    reservationId?: string; // 🌟 CHANGED TO STRING
    paymentMethod?: string;
    status?: string;
    fromDate?: string;
    toDate?: string;
    search?: string;
  },
  page: number = 1,
  limit: number = 10
) => {
  const fromDate = filters.fromDate ? new Date(filters.fromDate) : undefined;
  const toDate = filters.toDate ? new Date(filters.toDate) : undefined;

  return paymentRepository.findPayments(
    propertyId,
    {
      search: filters.search,
      reservationId: filters.reservationId, // 🌟 Now passes string correctly
      paymentMethod: filters.paymentMethod,
      status: filters.status,
      fromDate,
      toDate,
    },
    page,
    limit
  );
};

export const getPaymentById = async (paymentId: number) => {
  const payment = await paymentRepository.findPaymentById(paymentId);
  if (!payment) throw new Error('Payment not found');
  return payment;
};

export const getPaymentsByReservation = async (reservationId: string) => { // 🌟 CHANGED TO STRING
  return paymentRepository.findPaymentsByReservation(reservationId);
};

export const updatePayment = async (paymentId: number, data: any) => {
  const payment = await paymentRepository.findPaymentById(paymentId);
  if (!payment) throw new Error('Payment not found');

  if (data.amount && data.amount !== Number(payment.amount)) {
    const reservation = await findReservationById(payment.reservationId);
    if (!reservation) throw new Error('Reservation not found');

    const oldAmount = Number(payment.amount);
    const newAmount = Number(data.amount);
    const diff = newAmount - oldAmount;
    const newAmountPaid = Number(reservation.amountPaid || 0) + diff;

    if (newAmountPaid < 0) {
      throw new Error('Cannot reduce payment below zero');
    }

    await updateReservationFinancials(
      payment.reservationId,
      Number(reservation.totalAmount || 0),
      newAmountPaid
    );
  }

  return paymentRepository.updatePayment(paymentId, data);
};

// ✅ UPGRADED: Now respects the "Flag & Review" workflow
export const processRefund = async (_paymentId: number): Promise<never> => { throw new Error('Use the reservation refund request and approval workflow.'); };

export const getPaymentStatistics = async (propertyId: number) => {
  return paymentRepository.getPaymentStats(propertyId);
};
