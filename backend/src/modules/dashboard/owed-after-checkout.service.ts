import { prisma } from '../../shared/utils/prisma';

const money = (value: unknown) => Math.round(Number(value || 0) * 100) / 100;
const CREDIT_ACTIONS = ['CreditCheckoutApproved', 'Correction:credit-checkout'];
const RECENT_CHECKOUT_MS = 2 * 24 * 60 * 60 * 1000;

type OwedSummary = { totalCount: number; total: number; recentCount: number; recentTotal: number };

// Guests who have checked out but still owe money. The debt is read straight from the booking
// (total minus paid), so a payment recorded later removes the booking from this list on its own.
export async function getOwedAfterCheckout(propertyId: number, page = 1, limit = 20) {
  const recentCutoff = new Date(Date.now() - RECENT_CHECKOUT_MS);
  const offset = (page - 1) * limit;
  const [summaryRows, owing] = await Promise.all([
    prisma.$queryRaw<OwedSummary[]>`
      SELECT COUNT(*)::int AS "totalCount",
        COALESCE(SUM("balanceDue"), 0)::float8 AS total,
        COUNT(*) FILTER (WHERE "checkedOutAt" >= ${recentCutoff})::int AS "recentCount",
        COALESCE(SUM("balanceDue") FILTER (WHERE "checkedOutAt" >= ${recentCutoff}), 0)::float8 AS "recentTotal"
      FROM (
        SELECT r."reservationId",
          COALESCE(r."totalAmount", 0) - COALESCE(r."amountPaid", 0) AS "balanceDue",
          MAX(rr."actualCheckOut") AS "checkedOutAt"
        FROM reservations r
        LEFT JOIN reservation_rooms rr ON rr."reservationId" = r."reservationId"
        WHERE r."propertyId" = ${propertyId} AND r.status = 'Completed'
          AND COALESCE(r."totalAmount", 0) - COALESCE(r."amountPaid", 0) > 0.009
        GROUP BY r."reservationId"
      ) owing`,
    prisma.$queryRaw<{ reservationId: string }[]>`
      SELECT r."reservationId"
      FROM reservations r
      LEFT JOIN reservation_rooms rr ON rr."reservationId" = r."reservationId"
      WHERE r."propertyId" = ${propertyId} AND r.status = 'Completed'
        AND COALESCE(r."totalAmount", 0) - COALESCE(r."amountPaid", 0) > 0.009
      GROUP BY r."reservationId"
      ORDER BY MAX(rr."actualCheckOut") DESC NULLS LAST, r."reservationId"
      LIMIT ${limit} OFFSET ${offset}`,
  ]);
  const summary = summaryRows[0] || { totalCount: 0, total: 0, recentCount: 0, recentTotal: 0 };
  const ids = owing.map(row => row.reservationId);
  if (!ids.length) return { ...summary, bookings: [], page, limit, totalPages: Math.max(1, Math.ceil(summary.totalCount / limit)) };

  const [reservations, approvals] = await Promise.all([
    prisma.reservation.findMany({
      where: { reservationId: { in: ids }, propertyId },
      select: {
        reservationId: true, confirmationCode: true, guestNameSnapshot: true, guestPhoneSnapshot: true, totalAmount: true, amountPaid: true,
        platformGuest: { select: { fullName: true } }, propertyGuest: { select: { fullName: true } },
        reservationRooms: { select: { roomNumberSnapshot: true, actualCheckOut: true, room: { select: { roomNumber: true } } } },
      },
    }),
    prisma.auditLog.findMany({
      where: { entityType: 'Reservation', action: { in: CREDIT_ACTIONS }, OR: ids.map(id => ({ newData: { path: ['reservationId'], equals: id } })) },
      select: { newData: true, createdAt: true, user: { select: { fullName: true } } },
      orderBy: { createdAt: 'desc' },
    }),
  ]);

  // Most recent approval per booking (audits are newest first).
  const approvalFor = new Map<string, any>();
  for (const entry of approvals) {
    const data = entry.newData as any;
    if (data?.reservationId && !approvalFor.has(data.reservationId)) approvalFor.set(data.reservationId, { reason: data.reason || null, approvedBy: entry.user?.fullName || null, approvedAt: entry.createdAt });
  }

  const order = new Map(ids.map((id, index) => [id, index]));
  const bookings = reservations.map(res => {
    const departures = res.reservationRooms.map(r => r.actualCheckOut).filter(Boolean) as Date[];
    const approval = approvalFor.get(res.reservationId);
    return {
      reservationId: res.reservationId,
      confirmationCode: res.confirmationCode,
      guestName: res.guestNameSnapshot || res.platformGuest?.fullName || res.propertyGuest?.fullName || 'Guest',
      guestPhone: res.guestPhoneSnapshot || null,
      roomNumbers: res.reservationRooms.map(r => r.room?.roomNumber || r.roomNumberSnapshot).filter(Boolean),
      checkedOutAt: departures.length ? new Date(Math.max(...departures.map(d => d.getTime()))) : null,
      totalAmount: money(res.totalAmount),
      amountPaid: money(res.amountPaid),
      balanceDue: money(Number(res.totalAmount || 0) - Number(res.amountPaid || 0)),
      reason: approval?.reason || null,
      approvedBy: approval?.approvedBy || null,
    };
  }).filter(b => b.balanceDue > 0).sort((a, b) => (order.get(a.reservationId) ?? 0) - (order.get(b.reservationId) ?? 0));

  return {
    total: money(summary.total),
    totalCount: Number(summary.totalCount),
    recentTotal: money(summary.recentTotal),
    recentCount: Number(summary.recentCount),
    bookings,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(Number(summary.totalCount) / limit)),
  };
}
