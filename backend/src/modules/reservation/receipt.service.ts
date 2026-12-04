import { prisma } from '../../shared/utils/prisma';
import { atProperty } from '../../shared/utils/property-access';
import { Actor } from './recovery.service';

// Receipts are drawn in the browser, but every print (or share) is recorded here with the figures
// worked out on the server from the booking as it is at that moment. A row is never changed: a
// reprint is a new row with the next copy number, so what the guest was first given stays on record.

const DAY = 86_400_000;
const money = (n: unknown) => Math.round(Number(n || 0) * 100) / 100;
const dateOnly = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const nightsBetween = (from: Date, to: Date) => Math.max(0, Math.ceil((new Date(to).getTime() - new Date(from).getTime()) / DAY));
export const RECEIPT_FORMATS = ['A4', 'Thermal'] as const;
const fail = (message: string, statusCode = 400) => Object.assign(new Error(message), { statusCode });

/** The receipt's figures, the same way both receipt layouts compute them. Contains no guest contact details. */
export function receiptFigures(res: any) {
  const closed = ['Cancelled', 'NoShow', 'Expired'].includes(res.status);
  const totalAmount = money(res.totalAmount);
  const amountPaid = money(res.amountPaid);
  const active = (res.reservationRooms || []).filter((r: any) => !r.removedAt);
  const departure = active.reduce((latest: Date, r: any) => (new Date(r.checkOutDate) > latest ? new Date(r.checkOutDate) : latest), new Date(res.checkOutDate));
  const rooms = (res.reservationRooms || []).map((r: any) => {
    const nights = nightsBetween(r.checkInDate, r.checkOutDate);
    return {
      reservationRoomId: r.reservationRoomId, roomNumber: r.room?.roomNumber || r.roomNumberSnapshot || null, roomType: r.roomTypeNameSnapshot || r.roomType?.typeName || null,
      checkInDate: dateOnly(r.checkInDate), checkOutDate: dateOnly(r.checkOutDate), nights, rate: money(r.agreedPricePerNight),
      amount: r.removedAt ? 0 : money(Number(r.agreedPricePerNight) * nights), cancelled: Boolean(r.removedAt),
      earlierPriceAdjustment: money(r.usedNightsAdjustment), earlyDepartureCharge: money(r.earlyDeparturePenalty), status: r.status,
    };
  });
  return {
    status: res.status, confirmationCode: res.confirmationCode, checkInDate: dateOnly(res.checkInDate), departureDate: dateOnly(departure),
    nights: active.reduce((max: number, r: any) => Math.max(max, nightsBetween(r.checkInDate, r.checkOutDate)), 0) || nightsBetween(res.checkInDate, departure),
    rooms,
    charges: (res.charges || []).map((c: any) => ({ chargeId: c.chargeId, description: c.description, amount: money(c.amount) })),
    payments: (res.payments || []).map((p: any) => ({ paymentId: p.paymentId, date: p.paymentDate, method: p.paymentMethod, status: p.status, amount: money(p.amount) })),
    totalAmount, amountPaid, balanceDue: closed ? 0 : Math.max(0, money(totalAmount - amountPaid)),
  };
}

async function staffAt(actor: Actor) {
  const user = await prisma.user.findFirst({ where: { userId: actor.userId, ...atProperty(actor.propertyId), isActive: true }, select: { fullName: true, role: { select: { roleName: true } } } });
  if (!user || !['Manager', 'Receptionist'].includes(user.role.roleName)) throw fail('Only hotel staff can print receipts.', 403);
  return user;
}

export async function recordReceiptPrint(actor: Actor, reservationId: string, input: any) {
  const format = RECEIPT_FORMATS.includes(input?.format) ? input.format as string : null;
  if (!format) throw fail('Choose the A4 or thermal receipt.');
  const user = await staffAt(actor);
  for (let attempt = 0; ; attempt++) {
    try {
      return await prisma.$transaction(async tx => {
        const res = await tx.reservation.findFirst({ where: { reservationId, propertyId: actor.propertyId }, include: {
          reservationRooms: { orderBy: { reservationRoomId: 'asc' }, include: { room: { select: { roomNumber: true } }, roomType: { select: { typeName: true } } } },
          charges: { orderBy: { chargeId: 'asc' } }, payments: { orderBy: { paymentDate: 'asc' } },
        } });
        if (!res) throw fail('Reservation not found for this hotel.', 404);
        const figures = receiptFigures(res);
        const previous = await tx.receiptPrint.findFirst({ where: { reservationId }, orderBy: { copyNumber: 'desc' }, select: { copyNumber: true } });
        const first = previous ? await tx.receiptPrint.findFirst({ where: { reservationId, copyNumber: 1 }, select: { printedAt: true, totalAmount: true, amountPaid: true, balanceDue: true } }) : null;
        const saved = await tx.receiptPrint.create({ data: {
          propertyId: actor.propertyId, reservationId, copyNumber: (previous?.copyNumber || 0) + 1, format, printedBy: actor.userId, printedByName: user.fullName,
          status: res.status, totalAmount: figures.totalAmount, amountPaid: figures.amountPaid, balanceDue: figures.balanceDue, snapshot: JSON.parse(JSON.stringify(figures)),
        } });
        return {
          receiptPrintId: saved.receiptPrintId, copyNumber: saved.copyNumber, printedAt: saved.printedAt, reprint: saved.copyNumber > 1,
          original: first ? { printedAt: first.printedAt, totalAmount: Number(first.totalAmount), amountPaid: Number(first.amountPaid), balanceDue: Number(first.balanceDue) } : null,
        };
      });
    } catch (error: any) {
      // Two prints at the same moment: the second takes the next copy number.
      if (error?.code !== 'P2002' || attempt >= 2) throw error;
    }
  }
}

/** Every recorded print of a booking's receipt, oldest first, with what changed since the one before. */
export async function listReceiptPrints(actor: Actor, reservationId: string) {
  await staffAt(actor);
  const res = await prisma.reservation.findFirst({ where: { reservationId, propertyId: actor.propertyId }, select: { reservationId: true } });
  if (!res) throw fail('Reservation not found for this hotel.', 404);
  const rows = await prisma.receiptPrint.findMany({ where: { reservationId, propertyId: actor.propertyId }, orderBy: { copyNumber: 'asc' } });
  return rows.map(r => ({ receiptPrintId: r.receiptPrintId, copyNumber: r.copyNumber, format: r.format, printedAt: r.printedAt, printedByName: r.printedByName, status: r.status,
    totalAmount: Number(r.totalAmount), amountPaid: Number(r.amountPaid), balanceDue: Number(r.balanceDue), snapshot: r.snapshot }));
}
