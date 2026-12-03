// Shared fixture for front-desk verification scripts. LOCAL database only: creates two throwaway
// hotels, runs the checks, then deletes everything it created.
import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import express from 'express';
import jwt from 'jsonwebtoken';
import { prisma } from '../../src/shared/utils/prisma';
import { hotelDate } from '../../src/modules/reports/daily-overview.service';

export type Actor = { userId: number; propertyId: number };
type Stay = { room: any; from: number; to: number; rate?: number; status?: string };

export async function withDesk(name: string, run: (f: any) => Promise<void>) {
  assert(['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL!).hostname), 'Local database only.');
  const code = `${name}-${randomUUID().slice(0, 8)}`;
  const mk = (c: string) => prisma.property.create({ data: { propertyCode: c, propertyName: 'Desk fixture', businessName: 'Test', country: 'Ghana', propertyType: 'Hotel', timezone: 'Africa/Accra', isNonRefundable: false } });
  const hotel = await mk(code), other = await mk(`${code}-x`);
  const userIds: number[] = [];
  try {
    const roles = Object.fromEntries((await prisma.role.findMany()).map(r => [r.roleName, r.roleId]));
    const mkUser = async (p: number, n: string, role: string): Promise<Actor> => {
      const u = await prisma.user.create({ data: { propertyId: p, username: `${code}-${n}`, fullName: `Staff ${n}`, roleId: roles[role], passwordHash: 'no-login' } });
      userIds.push(u.userId); return { userId: u.userId, propertyId: p };
    };
    const desk = await mkUser(hotel.propertyId, 'desk', 'Receptionist'), desk2 = await mkUser(hotel.propertyId, 'desk2', 'Receptionist');
    const manager = await mkUser(hotel.propertyId, 'boss', 'Manager'), otherDesk = await mkUser(other.propertyId, 'other', 'Receptionist'), otherBoss = await mkUser(other.propertyId, 'oboss', 'Manager');
    const type = await prisma.roomType.create({ data: { propertyId: hotel.propertyId, typeName: 'Executive', basePrice: 350 } });
    const otherType = await prisma.roomType.create({ data: { propertyId: other.propertyId, typeName: 'Other', basePrice: 350 } });
    let n = 300, k = 0;
    const newRoom = (data: any = {}) => prisma.room.create({ data: { propertyId: hotel.propertyId, roomTypeId: type.roomTypeId, roomNumber: String(++n), housekeepingStatus: 'Clean', ...data } });
    const today = hotelDate(new Date(), 'Africa/Accra');
    const day = (x: number) => new Date(Date.parse(`${today}T00:00:00Z`) + x * 86400000);
    const iso = (x: number) => day(x).toISOString().slice(0, 10);
    const book = async (stays: Stay[], o: any = {}) => {
      const base = stays.reduce((s, x) => s + (x.rate ?? 350) * (x.to - x.from), 0);
      const paid = [...(o.pay || []), ...(o.online || [])].reduce((a: number, b: number) => a + b, 0);
      return prisma.reservation.create({ data: { propertyId: hotel.propertyId, confirmationCode: `${code}-${++k}`, guestNameSnapshot: `Guest ${k}`, source: 'Walk-in', status: (o.status || 'Confirmed') as any, staffId: desk.userId,
        totalAmount: o.total ?? Math.round(base * (1 + (o.tax || 0) / 100) * 100) / 100, amountPaid: paid, checkInDate: day(Math.min(...stays.map(s => s.from))), checkOutDate: day(Math.max(...stays.map(s => s.to))), ...o.data,
        reservationRooms: { create: stays.map(s => ({ roomId: s.room.roomId, roomTypeId: type.roomTypeId, roomNumberSnapshot: s.room.roomNumber, checkInDate: day(s.from), checkOutDate: day(s.to), agreedPricePerNight: s.rate ?? 350, status: (s.status || 'Reserved') as any, ...(s.status === 'CheckedIn' ? { actualCheckIn: new Date(), occupantName: 'In Room' } : {}) })) },
        payments: { create: [...(o.pay || []).map((amount: number) => ({ propertyId: hotel.propertyId, amount, paymentMethod: 'Cash' as any, receivedBy: desk.userId, paymentDate: o.paidAt || new Date() })), ...(o.online || []).map((amount: number) => ({ propertyId: hotel.propertyId, amount, paymentMethod: 'MobileMoney' as any, verifiedProvider: 'Moolre', verifiedAt: new Date() }))] },
      }, include: { reservationRooms: { orderBy: { reservationRoomId: 'asc' } }, payments: { orderBy: { paymentId: 'asc' } } } });
    };
    const state = async (id: string) => JSON.parse(JSON.stringify(await prisma.reservation.findUniqueOrThrow({ where: { reservationId: id }, include: { reservationRooms: { orderBy: { reservationRoomId: 'asc' } }, payments: { orderBy: { paymentId: 'asc' } }, refunds: { orderBy: { refundId: 'asc' } } } })));
    const audits = (id: string) => prisma.auditLog.findMany({ where: { newData: { path: ['reservationId'], equals: id } }, orderBy: { auditLogId: 'asc' } }) as Promise<any[]>;
    const api = (path: string, router: any) => {
      const app = express(); app.use(express.json()); app.use(path, router);
      return new Promise<any>(resolve => { const server = app.listen(0, () => {
        const base = `http://127.0.0.1:${(server.address() as any).port}`;
        const call = async (actor: any, method: string, url: string, body?: any) => {
          const user = await prisma.user.findUniqueOrThrow({ where: { userId: actor.userId } });
          const token = jwt.sign({ userId: user.userId, propertyId: actor.propertyId, roleId: user.roleId, username: user.username, type: 'staff' }, process.env.JWT_SECRET!, { expiresIn: '5m' });
          const res = await fetch(base + url, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, ...(body ? { body: JSON.stringify(body) } : {}) });
          return { status: res.status, body: await res.json().catch(() => null) as any };
        };
        resolve({ call, close: () => server.close() });
      }); });
    };
    await run({ hotel, other, desk, desk2, manager, otherDesk, otherBoss, type, otherType, newRoom, book, state, audits, day, iso, today, api, code, prisma, assert });
    console.log(`${name}: all checks passed`);
  } finally {
    for (const p of [hotel, other]) {
      const at = { propertyId: p.propertyId }, inRes = { reservation: at };
      await prisma.auditLog.deleteMany({ where: { OR: [at, { userId: { in: userIds } }] } });
      for (const m of ['cashMovement', 'shiftNote', 'cashCountIssue', 'cashCount']) if ((prisma as any)[m]) await (prisma as any)[m].deleteMany({ where: at });
      if ((prisma as any).reservationCharge) await (prisma as any).reservationCharge.deleteMany({ where: inRes });
      await prisma.refund.deleteMany({ where: at });
      await prisma.correctionRequest.deleteMany({ where: at });
      await prisma.payment.deleteMany({ where: inRes });
      await prisma.reservationRoom.deleteMany({ where: inRes });
      await prisma.reservation.deleteMany({ where: at });
      await prisma.propertyGuest.deleteMany({ where: at });
      await prisma.room.deleteMany({ where: at });
      await prisma.ratePlan.deleteMany({ where: at });
      await prisma.roomType.deleteMany({ where: at });
    }
    await prisma.user.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.property.deleteMany({ where: { propertyId: { in: [hotel.propertyId, other.propertyId] } } });
    await prisma.$disconnect();
  }
}
export const start = (name: string, run: (f: any) => Promise<void>) => withDesk(name, run).then(() => process.exit(0), error => { console.error(error); process.exit(1); });
