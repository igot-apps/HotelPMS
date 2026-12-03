import { PrismaClient } from '../../../src/generated/prisma';
const prisma = new PrismaClient();

export const createGuest = async (data: {
  propertyId: number;
  fullName: string;
  phone?: string | null;
  email?: string | null;
  idNumber?: string;
  address?: string;
  city?: string;
  country?: string;
  notes?: string;
}) => {
  return prisma.propertyGuest.create({
    data: {
      propertyId: data.propertyId,
      fullName: data.fullName,
      phone: data.phone,
      email: data.email,
      idNumber: data.idNumber,
      address: data.address,
      city: data.city,
      country: data.country,
      notes: data.notes,
      isActive: true,
    },
  });
};

export const findGuests = async (
  propertyId: number,
  searchTerm?: string,
  page: number = 1,
  limit: number = 10
) => {
  const skip = (page - 1) * limit;
  const take = skip + limit;
  const where: any = { propertyId, isActive: true };
  const onlineGuestWhere: any = {
    isActive: true,
    reservations: {
      some: { propertyId },
    },
  };

  if (searchTerm) {
    where.OR = [
      { fullName: { contains: searchTerm, mode: 'insensitive' } },
      { phone: { contains: searchTerm, mode: 'insensitive' } },
      { email: { contains: searchTerm, mode: 'insensitive' } },
      { idNumber: { contains: searchTerm, mode: 'insensitive' } },
    ];
    onlineGuestWhere.OR = [
      { fullName: { contains: searchTerm, mode: 'insensitive' } },
      { phone: { contains: searchTerm, mode: 'insensitive' } },
      { email: { contains: searchTerm, mode: 'insensitive' } },
    ];
  }

  const bookingHistory = { propertyId };
  const [propertyGuests, onlineGuests, propertyGuestTotal, onlineGuestTotal] = await Promise.all([
    prisma.propertyGuest.findMany({
      where,
      orderBy: { fullName: 'asc' },
      take,
      include: {
        _count: {
          select: {
            reservations: {
              where: bookingHistory,
            },
          },
        },
        reservations: {
          where: bookingHistory,
          orderBy: { checkInDate: 'desc' },
          take: 1,
          select: { checkInDate: true },
        },
      },
    }),
    prisma.platformGuest.findMany({
      where: onlineGuestWhere,
      orderBy: { fullName: 'asc' },
      take,
      select: {
        guestId: true,
        fullName: true,
        phone: true,
        email: true,
        createdAt: true,
        _count: {
          select: {
            reservations: {
              where: bookingHistory,
            },
          },
        },
        reservations: {
          where: bookingHistory,
          orderBy: { checkInDate: 'desc' },
          take: 1,
          select: { checkInDate: true },
        },
      },
    }),
    prisma.propertyGuest.count({ where }),
    prisma.platformGuest.count({ where: onlineGuestWhere }),
  ]) as [any[], any[], number, number];

  const guests = [
    ...propertyGuests.map((guest) => ({
      ...guest,
      guestType: 'property',
      dateRegistered: guest.createdAt,
      totalBookings: guest._count.reservations,
      lastStayDate: guest.reservations[0]?.checkInDate ?? null,
    })),
    ...onlineGuests.map((guest) => ({
      ...guest,
      guestType: 'online',
      dateRegistered: guest.createdAt,
      idNumber: null,
      city: null,
      country: null,
      totalBookings: guest._count.reservations,
      lastStayDate: guest.reservations[0]?.checkInDate ?? null,
    })),
  ].sort((a, b) => a.fullName.localeCompare(b.fullName, undefined, { sensitivity: 'base' })
    || a.guestType.localeCompare(b.guestType));

  return {
    guests: guests.slice(skip, skip + limit),
    total: propertyGuestTotal + onlineGuestTotal,
    page,
    limit,
  };
};

export const findGuestById = async (guestId: number) => {
  return prisma.propertyGuest.findUnique({
    where: { guestId },
    include: {
      reservations: {
        orderBy: { createdAt: 'desc' },
        include: {
          property: {
            select: { propertyId: true, propertyName: true },
          },
          reservationRooms: {
            include: {
              room: { include: { roomType: true } },
            },
          },
          payments: true,
        },
      },
    },
  });
};

export const findGuestByPhone = async (propertyId: number, phone: string) => {
  return prisma.propertyGuest.findFirst({
    where: { propertyId, phone },
  });
};

export const findGuestByEmail = async (propertyId: number, contact: string) => {
  return prisma.propertyGuest.findFirst({
    where: { 
      propertyId, 
      email: contact, 
      isActive: true 
    },
  });
};

export type GuestActor = { userId: number; propertyId: number };
const GUEST_FIELDS = ['fullName', 'phone', 'email', 'idNumber', 'address', 'city', 'country', 'notes', 'isActive'];

// Guest changes and their audit entry are saved together, so no edit can happen without a trace.
const saveGuest = (guestId: number, data: any, action: string, actor?: GuestActor) => prisma.$transaction(async tx => {
  const before: any = await tx.propertyGuest.findUnique({ where: { guestId } });
  const after: any = await tx.propertyGuest.update({ where: { guestId }, data });
  const changed = GUEST_FIELDS.filter(field => (before?.[field] ?? null) !== (after[field] ?? null));
  if (actor && changed.length) {
    const pick = (guest: any) => Object.fromEntries(changed.map(field => [field, guest?.[field] ?? null]));
    await tx.auditLog.create({ data: { propertyId: actor.propertyId, userId: actor.userId, entityType: 'Guest', entityId: guestId, action, oldData: pick(before), newData: { guestId, guestName: after.fullName, changed, ...pick(after) } } });
  }
  return after;
});

export const updateGuest = async (
  guestId: number,
  data: Partial<{
    fullName: string;
    phone: string | null;
    email: string | null;
    idNumber: string;
    address: string;
    city: string;
    country: string;
    notes: string;
    isActive: boolean;
  }>,
  actor?: GuestActor
) => saveGuest(guestId, data, 'GuestUpdated', actor);

export const deleteGuest = async (guestId: number, actor?: GuestActor) => saveGuest(guestId, { isActive: false }, 'GuestDeactivated', actor);

export const getGuestStats = async (guestId: number) => {
  const guest = await prisma.propertyGuest.findUnique({
    where: { guestId },
    include: {
      reservations: {
        // 🌟 CHANGED: Updated to new enum values
        where: { status: { in: ['Completed', 'Cancelled'] } },
        include: { payments: true },
      },
    },
  });

  if (!guest) return null;

  // 🌟 CHANGED: 'CheckedOut' is now 'Completed'
  const completedReservations = guest.reservations.filter(
    (r: any) => r.status === 'Completed'
  );

  const totalSpent = guest.reservations.reduce((sum: number, r: any) => {
    const paid = r.payments.filter((p: any) => p.status === 'Completed').reduce((ps: number, p: any) => {
      const amount = typeof p.amount === 'number' ? p.amount : Number(p.amount);
      return ps + amount;
    }, 0);
    return sum + paid;
  }, 0);

  const sortedReservations = [...guest.reservations].sort(
    (a: any, b: any) => new Date(b.checkInDate).getTime() - new Date(a.checkInDate).getTime()
  );
  const lastStayDate = sortedReservations.length > 0 ? sortedReservations[0].checkInDate : null;

  return {
    guestId: guest.guestId,
    fullName: guest.fullName,
    phone: guest.phone,
    totalReservations: guest.reservations.length,
    completedStays: completedReservations.length,
    totalSpent,
    lastStayDate,
    isActive: guest.isActive,
  };
};

export const getGuestReservations = async (guestId: number) => {
  return prisma.reservation.findMany({
    where: { propertyGuestId: guestId },
    orderBy: { createdAt: 'desc' },
    include: {
      property: { select: { propertyId: true, propertyName: true } },
      reservationRooms: {
        include: {
          room: { include: { roomType: true } },
        },
      },
      payments: true,
    },
  });
};

export const updateGuestLastStay = async (guestId: number) => {
  return prisma.propertyGuest.findUnique({ where: { guestId } });
};
