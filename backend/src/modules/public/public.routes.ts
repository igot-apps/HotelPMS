import { Router, Response } from 'express';
import { Prisma } from '../../generated/prisma';
import { prisma } from '../../shared/utils/prisma';
import { idempotency } from '../../shared/middleware/idempotency';
import jwt from 'jsonwebtoken'; // Ensure this is imported at the top of the file
import { verifyGuestPayment } from '../payment/guest-payment.service';
import { initializeGuestPayment, checkGuestPaymentStatus, submitGuestPaymentOtp } from '../payment/guest-payment-attempt.service';
import { createHotelReservation } from '../reservation/booking-creation.service';
import { expireOnlineHolds } from '../reservation/online-hold.service';
import { onlineBookableRoom } from '../reservation/stay-timing';
import { cancelGuestReservation } from '../reservation/guest-cancellation.service';
import { publicPhotoReferences, publicRoomPhotoReferences } from './public-images.routes';
import { resolveWebsiteHostname } from '../property/website-domain.service';
import { canBookOnline, OnlineBookingPausedError, publicBookingFields } from '../reservation/public-booking-policy';
import { centralGuestSessionVersion, guestJwtSecret, guestWebsiteScope } from './guest-website-scope';
import { changeGuestPassword, guestProfile, updateGuestProfile } from './guest-profile.service';
import { moolreMode } from '../payment/moolre.client';
import { getSubscriptionConfig } from '../payment/subscription-access';


const router = Router();
router.get('/pricing', async (_req, res: Response) => {
  try {
    const config = await getSubscriptionConfig();
    return res.json({
      success: true,
      data: {
        packages: config.packages.filter((plan) => plan.active),
        custom: config.custom.enabled ? config.custom : null,
        discounts: config.discounts,
        trial: config.trial,
      },
    });
  } catch {
    return res.status(500).json({ success: false, message: 'Could not load pricing.' });
  }
});
router.get('/website', async (req: any, res: Response) => {
  try {
    const site = await resolveWebsiteHostname(String(req.query.hostname || ''));
    if (!site) return res.status(404).json({ success: false, message: 'This hotel website is not available yet.' });
    return res.json({ success: true, data: { propertyCode: site.propertyCode, propertyName: site.propertyName, hostname: site.hostname, kind: site.kind } });
  } catch { return res.status(500).json({ success: false, message: 'Could not load this hotel website.' }); }
});
router.use(async (_req, _res, next) => {
  try { await expireOnlineHolds(); next(); } catch (error) { next(error); }
});

export const requireBookingGuest = async (req: any, res: Response, next: import('express').NextFunction) => {
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw new Error();
    const payload = jwt.verify(header.slice(7), guestJwtSecret()) as jwt.JwtPayload;
    const guestId = ['central_guest', 'hotel_guest'].includes(payload.type) ? payload.platformGuestId : null;
    if (!Number.isSafeInteger(guestId)) throw new Error();
    const scope = await guestWebsiteScope(req);
    const propertyId = payload.type === 'hotel_guest' ? payload.propertyId : null;
    if (scope.origin && scope.propertyId !== propertyId) throw new Error();
    const guest = await prisma.platformGuest.findUnique({ where: { guestId } });
    if (!guest?.isActive) throw new Error();
    if (payload.type === 'hotel_guest') {
      if (!Number.isSafeInteger(propertyId) || typeof payload.email !== 'string') throw new Error();
      const account = await prisma.hotelGuestAccount.findUnique({
        where: { propertyId_email: { propertyId, email: payload.email } },
        include: { property: { select: { propertyCode: true, isActive: true, status: true, isOnlineBookingEnabled: true } } },
      });
      if (!account || account.platformGuestId !== guestId || account.sessionVersion !== payload.sessionVersion
        || !guest.isEmailVerified || guest.email?.trim().toLowerCase() !== account.email
        || !account.property.isActive || account.property.status !== 'Active' || !account.property.isOnlineBookingEnabled) throw new Error();
      if (req.params.propertyCode && req.params.propertyCode !== account.property.propertyCode) {
        res.status(404).json({ success: false, message: 'Booking or hotel not found.' });
        return;
      }
    } else if (!guest.isEmailVerified || !guest.centralPasswordHash
      || payload.sessionVersion !== centralGuestSessionVersion(guest.centralPasswordHash)) {
      throw new Error();
    }
    req.bookingGuest = guest;
    req.guestPropertyId = propertyId;
    req.guestOrigin = scope.origin;
    next();
  } catch {
    res.status(401).json({ success: false, message: 'Please sign in as a guest to book and pay.' });
  }
};

// 🌟 HELPER: Haversine Formula to calculate distance in KM
const getDistanceKm = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
  const R = 6371; // Earth's radius in KM
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = 
    Math.sin(dLat/2) * Math.sin(dLat/2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
    Math.sin(dLon/2) * Math.sin(dLon/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c;
};

// Same rule as the online booking itself (onlineBookableRoom): tonight's occupancy does not hide future dates.
const availableRoomsForStay = (checkInDate: Date, checkOutDate: Date): Prisma.RoomWhereInput => ({
  ...onlineBookableRoom(checkInDate, checkOutDate),
});

// ============================================================
// 🌟 0. DISCOVER: Fetch all public properties with GPS sorting & TRUE Availability
// ⚠️ MUST BE FIRST - Before any /:propertyCode routes!
// ============================================================
router.get('/discover', async (req: any, res: Response) => {
  try {
    const { search, userLat, userLng, checkIn, checkOut, maxPrice, amenity, availability = 'all', page = '1', limit = '9' } = req.query;
    if (!['all', 'available', 'unavailable'].includes(String(availability))) {
      return res.status(400).json({ success: false, message: 'Choose a valid availability filter.' });
    }
    const pageNum = Math.max(1, parseInt(page as string, 10) || 1);
    const limitNum = Math.min(50, Math.max(1, parseInt(limit as string, 10) || 9));
    const skip = (pageNum - 1) * limitNum;
    const hasLocation = userLat !== undefined && userLng !== undefined;
    const latitude = Number(userLat);
    const longitude = Number(userLng);
    if ((userLat !== undefined || userLng !== undefined) && (
      !hasLocation || String(userLat).trim() === '' || String(userLng).trim() === ''
      || !Number.isFinite(latitude) || latitude < -90 || latitude > 90
      || !Number.isFinite(longitude) || longitude < -180 || longitude > 180
    )) {
      return res.status(400).json({ success: false, message: 'Provide valid latitude and longitude.' });
    }

    if (Boolean(checkIn) !== Boolean(checkOut)) {
      return res.status(400).json({ success: false, message: 'Provide both arrival and departure dates to search availability.' });
    }
    const checkInDate = checkIn ? new Date(`${String(checkIn)}T00:00:00.000Z`) : null;
    const checkOutDate = checkOut ? new Date(`${String(checkOut)}T00:00:00.000Z`) : null;
    if (checkInDate && checkOutDate && (
      Number.isNaN(checkInDate.getTime()) || Number.isNaN(checkOutDate.getTime()) || checkOutDate <= checkInDate
    )) {
      return res.status(400).json({ success: false, message: 'Departure must be after arrival.' });
    }

    const where: any = {
      isOnlineBookingEnabled: true,
    };

    const availabilityFrom = checkInDate || new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
    const availabilityTo = checkOutDate || new Date(availabilityFrom.getTime() + 86400000);
    const availableRoomFilter = availableRoomsForStay(availabilityFrom, availabilityTo);
    const parsedMaxPrice = Number(maxPrice);
    const roomTypeFilter: any = { isActive: true };
    if (Number.isFinite(parsedMaxPrice) && parsedMaxPrice > 0) {
      roomTypeFilter.basePrice = { lte: parsedMaxPrice };
    }
    if (amenity && String(amenity).trim()) {
      roomTypeFilter.amenities = {
        some: { amenity: { name: { equals: String(amenity).trim(), mode: 'insensitive' } } }
      };
    }
    // Keep unavailable hotels in the default results. Filter availability in the
    // database before counting, distance sorting, or pagination.
    if (roomTypeFilter.basePrice || roomTypeFilter.amenities) {
      where.roomTypes = { some: roomTypeFilter };
    }
    const availableRoomTypes = { some: { ...roomTypeFilter, rooms: { some: availableRoomFilter } } };
    const now = new Date();
    const bookable = {
      isActive: true, status: 'Active', roomTypes: availableRoomTypes,
      OR: [
        { subscriptionStatus: 'Trial', OR: [{ trialEndsAt: null }, { trialEndsAt: { gt: now } }] },
        { subscriptionStatus: 'Active', OR: [{ subscriptionEndsAt: null }, { subscriptionEndsAt: { gt: now } }] },
      ],
    };
    if (availability === 'available') where.AND = [bookable];
    if (availability === 'unavailable') where.NOT = bookable;

    if (search && String(search).trim() !== '') {
      const searchTerm = String(search).trim();
      where.OR = [
        { propertyName: { contains: searchTerm, mode: 'insensitive' } },
        { area: { contains: searchTerm, mode: 'insensitive' } },
        { city: { contains: searchTerm, mode: 'insensitive' } },
        { region: { contains: searchTerm, mode: 'insensitive' } },
        { country: { contains: searchTerm, mode: 'insensitive' } },
      ];
    }

    let total: number;
    let pageIds: number[] | undefined;
    if (hasLocation) {
      // Rank the entire matching set using lightweight coordinates before loading
      // this page's photos and other large profile fields.
      const candidates = await prisma.property.findMany({
        where, select: { propertyId: true, latitude: true, longitude: true },
      });
      const distance = (hotel: typeof candidates[number]) => hotel.latitude === null || hotel.longitude === null
        ? Infinity : getDistanceKm(latitude, longitude, hotel.latitude, hotel.longitude);
      candidates.sort((a, b) => {
        const aDistance = distance(a), bDistance = distance(b);
        return aDistance === bDistance ? a.propertyId - b.propertyId : aDistance - bDistance;
      });
      total = candidates.length;
      pageIds = candidates.slice(skip, skip + limitNum).map(hotel => hotel.propertyId);
    } else {
      total = await prisma.property.count({ where });
    }

    const properties = await prisma.property.findMany({
      where: pageIds ? { AND: [where, { propertyId: { in: pageIds } }] } : where,
      ...(pageIds ? {} : { skip }),
      take: limitNum,
      orderBy: { propertyId: 'asc' },
      select: {
        ...publicBookingFields,
        propertyId: true,
        propertyCode: true,
        propertyName: true,
        address: true,
        area: true,
        city: true,
        region: true,
        country: true,
        publicDescription: true,
        coverImage: true,
        galleryImages: true,
        updatedAt: true,
        primaryPhone: true,
        primaryPhoneWhatsappOnly: true,
        latitude: true,
        longitude: true,
        roomTypes: {
          where: roomTypeFilter,
          select: { roomTypeId: true, basePrice: true, rooms: { where: availableRoomFilter, take: 1, select: { roomId: true } }, amenities: { select: { amenity: { select: { name: true, propertyId: true } } } } },
          orderBy: { basePrice: 'asc' },
        }
      }
    });

    let formatted = await Promise.all(properties.map(async p => {
      let distanceText: string | null = null;
      let distanceKm = Number.POSITIVE_INFINITY;

      if (hasLocation && p.latitude !== null && p.longitude !== null) {
        const km = getDistanceKm(
          latitude,
          longitude,
          p.latitude, 
          p.longitude
        );
        distanceKm = km;
        distanceText = km < 1 ? `${Math.round(km * 1000)} m away` : `${km.toFixed(1)} km away`;
      }

      const onlineBookingAvailable = canBookOnline(p, now);
      const availableRooms = onlineBookingAvailable ? await prisma.room.count({
          where: {
            propertyId: p.propertyId,
            roomType: roomTypeFilter,
            ...availableRoomFilter,
          }
        }) : 0;

      const bookableTypes = p.roomTypes.filter(type => type.rooms?.length > 0);
      const displayTypes = bookableTypes.length ? bookableTypes : p.roomTypes;
      return {
        propertyCode: p.propertyCode,
        propertyName: p.propertyName,
        address: p.address,
        area: p.area,
        city: p.city,
        region: p.region,
        country: p.country,
        description: p.publicDescription,
        coverImage: publicPhotoReferences(p.propertyCode, p.coverImage, p.galleryImages, p.updatedAt, 'card')[0] || null,
        galleryImages: publicPhotoReferences(p.propertyCode, p.coverImage, p.galleryImages, p.updatedAt, 'card').slice(1),
        primaryPhone: p.primaryPhone,
        primaryPhoneWhatsappOnly: p.primaryPhoneWhatsappOnly,
        minPrice: displayTypes.length > 0 ? Number(displayTypes[0].basePrice) : null,
        availableRooms,
        onlineBookingAvailable,
        availabilityStatus: availableRooms > 0 ? 'available' : 'unavailable',
        availabilityCheckIn: availabilityFrom.toISOString().slice(0, 10),
        availabilityCheckOut: availabilityTo.toISOString().slice(0, 10),
        rating: null,
        distance: distanceText,
        distanceKm: distanceKm,
        // The hotel catalog also contains unused amenities. Advertise only
        // actual assignments on room types eligible for this search.
        amenities: [...new Map(p.roomTypes.flatMap(type => (type.amenities || [])
          .filter(link => link.amenity.propertyId === p.propertyId)
          .map(link => [link.amenity.name.trim().toLowerCase(), link.amenity.name] as const))).values()]
      };
    }));

    if (pageIds) {
      const ranks = new Map(pageIds.map((id, index) => [id, index]));
      const codeRanks = new Map(properties.map(hotel => [hotel.propertyCode, ranks.get(hotel.propertyId)!]));
      formatted.sort((a, b) => codeRanks.get(a.propertyCode)! - codeRanks.get(b.propertyCode)!);
    }

    const amenityOptions = await prisma.amenity.findMany({
      where: { property: { isOnlineBookingEnabled: true } },
      select: { name: true },
      distinct: ['name'],
      orderBy: { name: 'asc' },
      take: 30,
    });

    return res.json({ 
      success: true, 
      data: { 
        hotels: formatted, 
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum),
        amenities: amenityOptions.map(item => item.name),
      } 
    });
  } catch (error: any) {
    console.error('❌ Discover Endpoint Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
});

// Helper to check if property is online-booking enabled
const checkOnlineBookingEnabled = async (propertyCode: string) => {
  const property = await prisma.property.findUnique({
    where: { propertyCode },
    select: { propertyId: true, isOnlineBookingEnabled: true, taxPercentage: true }
  });
  if (!property) throw new Error('Property not found');
  if (!property.isOnlineBookingEnabled) throw new Error('Online booking is currently disabled for this property.');
  return property;
};

// ============================================================
// 🌟 6. GET GUEST RESERVATIONS (Paginated)
// ⚠️ MUST BE PLACED BEFORE ANY /:propertyCode ROUTES!
// ============================================================
router.post('/reservations/:reservationId/cancel', requireBookingGuest, idempotency, async (req: any, res: Response) => {
  try {
    const data = await cancelGuestReservation(req.params.reservationId, req.bookingGuest.guestId, req.body.reason, req.guestPropertyId);
    return res.json({ success: true, data });
  } catch (error: any) {
    return res.status(error.statusCode || 400).json({ success: false, message: error.message });
  }
});

const profileError = (res: Response, error: any, fallback: string) => {
  if (error?.status) return res.status(error.status).json({ success: false, message: error.message });
  if (error?.code === 'P2002') return res.status(409).json({ success: false, message: 'This number is already linked to another guest account.' });
  return res.status(500).json({ success: false, message: fallback });
};
router.get('/profile', requireBookingGuest, (req: any, res: Response) => res.json({ success: true, data: guestProfile(req.bookingGuest) }));
router.patch('/profile', requireBookingGuest, async (req: any, res: Response) => {
  try { return res.json({ success: true, data: await updateGuestProfile(req.bookingGuest, req.body || {}) }); }
  catch (error) { return profileError(res, error, 'Could not update your profile. Please try again.'); }
});
router.post('/profile/password', requireBookingGuest, async (req: any, res: Response) => {
  try { return res.json({ success: true, data: await changeGuestPassword(req.bookingGuest, req.guestPropertyId, req.body || {}) }); }
  catch (error) { return profileError(res, error, 'Could not change your password. Please try again.'); }
});

router.get('/reservations', requireBookingGuest, async (req: any, res: Response) => {
  try {
    const site = req.query.siteHostname ? await resolveWebsiteHostname(String(req.query.siteHostname)) : null;
    if (req.query.siteHostname && !site) return res.status(404).json({ success: false, message: 'Hotel website unavailable.' });
    if (req.guestPropertyId && site && req.guestPropertyId !== site.propertyId) {
      return res.status(404).json({ success: false, message: 'Hotel website unavailable.' });
    }
    const propertyId = req.guestPropertyId ?? site?.propertyId;
    // Optional: one booking only (links from the hotel assistant). Still limited to this guest's own bookings.
    const onlyReservation = req.query.reservationId;
    if (onlyReservation !== undefined && (typeof onlyReservation !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(onlyReservation))) {
      return res.status(400).json({ success: false, message: 'Invalid booking link.' });
    }
    // 🌟 1. Extract pagination params
    const { page = '1', limit = '5' } = req.query;
    const pageNum = Math.max(1, parseInt(page as string, 10));
    const limitNum = Math.min(20, Math.max(1, parseInt(limit as string, 10))); // Cap at 20
    const skip = (pageNum - 1) * limitNum;

    const whereClause = { 
      platformGuestId: req.bookingGuest.guestId,
      source: 'Website',
      ...(propertyId ? { propertyId } : {}),
      ...(onlyReservation ? { reservationId: onlyReservation as string } : {}),
    };

    // 🌟 2. Get total count for pagination calculations
    const total = await prisma.reservation.count({ where: whereClause });

    // 🌟 3. Get paginated reservations
    const reservations = await prisma.reservation.findMany({
      where: whereClause,
      include: {
        property: { select: { propertyName: true, city: true, propertyCode: true, cancellationPolicy: true, isNonRefundable: true } },
        reservationRooms: { include: { roomType: { select: { typeName: true } } } },
        refunds: { select: { amount: true, returnedAt: true, method: true, isSimulated: true } },
        correctionRequests: { where: { action: 'refund', status: { in: ['Pending', 'Approved'] } }, select: { status: true } },
      },
      orderBy: [
     { checkInDate: 'desc' },
     { createdAt: 'desc' } 
   ],
      skip,
      take: limitNum
    });

    // 🌟 4. Return data with pagination metadata
    return res.json({ 
      success: true, 
      data: reservations,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages: Math.ceil(total / limitNum)
      }
    });
  } catch (error: any) {
    console.error('❌ Fetch Reservations Error:', error);
    return res.status(401).json({ success: false, message: 'Invalid or expired token' });
  }
});


// ============================================================
// 1. GET PUBLIC PROPERTY DETAILS
// ============================================================
router.get('/:propertyCode', async (req: any, res: Response) => {
  try {
    const { propertyCode } = req.params;
    await checkOnlineBookingEnabled(propertyCode);
    const property = await prisma.property.findUnique({
      where: { propertyCode },
      select: {
        ...publicBookingFields,
        propertyId: true, propertyCode: true, propertyName: true, businessName: true,
        coverImage: true, galleryImages: true, updatedAt: true, publicDescription: true, cancellationPolicy: true, isNonRefundable: true,
        houseRules: true, taxPercentage: true, checkInTime: true, checkOutTime: true,
        address: true, area: true, city: true, region: true, country: true, latitude: true, longitude: true, primaryPhone: true, primaryPhoneWhatsappOnly: true, primaryEmail: true,
      }
    });
    if (!property) return res.status(404).json({ success: false, message: 'Property not found.' });
    const photos = publicPhotoReferences(property.propertyCode, property.coverImage, property.galleryImages, property.updatedAt, 'full');
    const { isActive, status, isOnlineBookingEnabled, subscriptionStatus, trialEndsAt, subscriptionEndsAt, ...profile } = property;
    const onlineBookingAvailable = canBookOnline({ isActive, status, isOnlineBookingEnabled, subscriptionStatus, trialEndsAt, subscriptionEndsAt });
    return res.json({ success: true, data: { ...profile, onlineBookingAvailable, paymentTestMode: moolreMode() !== 'live', coverImage: photos[0] || null, galleryImages: photos.slice(1) } });
  } catch (error: any) {
    if (error.message.includes('disabled') || error.message.includes('not found')) {
      return res.status(404).json({ success: false, message: error.message });
    }
    return res.status(500).json({ success: false, message: error.message });
  }
});

// ============================================================
// 2. GET AVAILABLE ROOM TYPES
// ============================================================
router.get('/:propertyCode/room-types', async (req: any, res: Response) => {
  try {
    const { propertyCode } = req.params;
    const { checkIn, checkOut, page = '1', limit = '6' } = req.query;
    const property = await checkOnlineBookingEnabled(propertyCode);
    const pageNum = Math.max(1, parseInt(page as string, 10) || 1);
    const limitNum = Math.min(20, Math.max(1, parseInt(limit as string, 10) || 6));

    const roomTypes = await prisma.roomType.findMany({
      where: { propertyId: property.propertyId, isActive: true },
      orderBy: { basePrice: 'asc' },
      include: {
        amenities: { include: { amenity: { select: { name: true, icon: true } } } },
        _count: { select: { rooms: { where: { operationalStatus: 'Available', housekeepingStatus: 'Clean', isOnlineBookable: true } } } }
      }
    });

    let availableRoomTypes = roomTypes;
    if (checkIn && checkOut) {
      const checkInDate = new Date(checkIn as string);
      const checkOutDate = new Date(checkOut as string);
      const availabilityChecks = await Promise.all(
        roomTypes.map(async (rt) => {
          const availableCount = await prisma.room.count({
            where: { propertyId: property.propertyId, roomTypeId: rt.roomTypeId, ...availableRoomsForStay(checkInDate, checkOutDate) }
          });
          return { ...rt, availableRooms: availableCount, isAvailable: availableCount > 0 };
        })
      );
      availableRoomTypes = availabilityChecks.filter(rt => rt.isAvailable);
    }

    const total = availableRoomTypes.length;
    const totalPages = Math.ceil(total / limitNum);
    // Room photos are sent as image addresses, not the photo data itself.
    const paginatedData = availableRoomTypes.slice((pageNum - 1) * limitNum, pageNum * limitNum).map(rt => {
      const photos = publicRoomPhotoReferences(propertyCode, rt.roomTypeId, rt.coverImage, rt.galleryImages, rt.updatedAt, 'card');
      return { ...rt, coverImage: photos[0] || null, galleryImages: photos.slice(1) };
    });

    return res.json({ 
      success: true, 
      data: paginatedData,
      pagination: { page: pageNum, limit: limitNum, total, totalPages }
    });
  } catch (error: any) {
    if (error.message.includes('disabled') || error.message.includes('not found')) {
      return res.status(404).json({ success: false, message: error.message });
    }
    return res.status(500).json({ success: false, message: error.message });
  }
});

// ============================================================
// 3. CREATE A PUBLIC WEB RESERVATION
// ============================================================
router.post('/:propertyCode/reservations', requireBookingGuest, idempotency, async (req: any, res: Response) => {
  try {
    const property = await checkOnlineBookingEnabled(req.params.propertyCode);
    const reservation = await createHotelReservation({ propertyId: property.propertyId, platformGuestId: req.bookingGuest.guestId, roomTypeId: req.body.roomTypeId, checkInDate: req.body.checkInDate, checkOutDate: req.body.checkOutDate, notes: req.body.notes, source: 'Website' }, true);
    return res.status(201).json({ success: true, data: { reservationId: reservation.reservationId, confirmationCode: reservation.confirmationCode, totalAmount: reservation.totalAmount, guestName: req.bookingGuest.fullName } });
  } catch (error: any) {
    if (error instanceof OnlineBookingPausedError) return res.status(409).json({ success: false, code: error.code, message: error.message });
    return res.status(400).json({ success: false, message: error.message });
  }
});

// ============================================================
// 4. INITIALIZE GUEST PAYMENT
// ============================================================
router.post('/:propertyCode/payments/initialize', requireBookingGuest, idempotency, async (req: any, res: Response) => {
  try {
    if (typeof req.body.reservationId !== 'string') return res.status(400).json({ success: false, message: 'Reservation ID is required.' });
    return res.json({ success: true, data: await initializeGuestPayment(
      req.params.propertyCode, req.body.reservationId, req.bookingGuest, { phone: req.body.phone, network: req.body.network, newCode: req.body.newCode === true },
    ) });
  } catch (error: any) {
    return res.status(error.statusCode || 400).json({ success: false, code: error instanceof OnlineBookingPausedError ? error.code : undefined, message: error.message || 'Could not start payment. Check payment status before retrying.' });
  }
});

// The guest types the SMS code Moolre sent; this verifies the phone and sends the payment prompt.
router.post('/:propertyCode/payments/otp', requireBookingGuest, idempotency, async (req: any, res: Response) => {
  try {
    if (typeof req.body.reservationId !== 'string') return res.status(400).json({ success: false, message: 'Reservation ID is required.' });
    return res.json({ success: true, data: await submitGuestPaymentOtp(req.params.propertyCode, req.body.reservationId, req.bookingGuest, req.body.otp) });
  } catch (error: any) {
    return res.status(error.statusCode || 400).json({ success: false, message: error.message || 'Could not check the code. Check payment status before retrying.' });
  }
});

router.get('/:propertyCode/reservations/:reservationId/payment-status', requireBookingGuest, async (req: any, res: Response) => {
  try {
    return res.json({ success: true, data: await checkGuestPaymentStatus(req.params.propertyCode, req.params.reservationId, req.bookingGuest.guestId) });
  } catch (error: any) {
    return res.status(error.statusCode || 400).json({ success: false, message: error.message || 'Could not check payment status. Please try again.' });
  }
});

// ============================================================
// 5. VERIFY GUEST PAYMENT
// ============================================================
router.get('/:propertyCode/payments/verify/:reference', requireBookingGuest, async (req: any, res: Response) => {
  try {
    const { propertyCode, reference } = req.params;
    const reservationId = /^RES-([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})-/i.exec(reference)?.[1]
      ?? (/^RES-[0-9a-f]{20}$/.test(reference) ? (await prisma.guestPaymentAttempt.findUnique({ where: { reference }, select: { reservationId: true } }))?.reservationId : undefined);
    const owned = reservationId && await prisma.reservation.findFirst({
      where: { reservationId, platformGuestId: req.bookingGuest.guestId, source: 'Website', property: { propertyCode } },
      select: { reservationId: true },
    });
    if (!owned) return res.status(404).json({ success: false, message: 'Payment not found.' });
    const payment = await verifyGuestPayment(propertyCode, reference);
    const { amount, channel, confirmationCode, bookingStatus, requiresRefundReview } = payment.data;
    return res.json({ success: true, status: payment.status, data: { amount, channel, confirmationCode, bookingStatus, requiresRefundReview } });
  } catch (error: any) {
    console.error('Moolre Verify Error:', error.message);
    return res.status(error.statusCode || 500).json({ success: false, message: 'Could not verify guest payment. Please try again.' });
  }
});

// ============================================================
// 🌟 6. PUBLIC GUEST REGISTRATION
// ============================================================
router.post('/auth/register', async (req: any, res: Response) => {
  try {
    const { fullName, phone, email, password } = req.body;

    if (!fullName || !phone || !password) {
      return res.status(400).json({ 
        success: false, 
        message: 'Full name, phone, and password are required' 
      });
    }

    // Check if phone already exists
    const existingGuest = await prisma.platformGuest.findUnique({
      where: { phone: phone.trim() }
    });

    if (existingGuest) {
      return res.status(400).json({ 
        success: false, 
        message: 'An account with this phone number already exists. Please login instead.' 
      });
    }

    // Hash password
    const bcrypt = require('bcryptjs');
    const hashedPassword = await bcrypt.hash(password, 10);

    // Create guest
    // ✅ NEW
    const guest = await prisma.platformGuest.create({
      data: {
        fullName: fullName.trim(),
        phone: phone.trim(),
        email: email?.trim() || undefined, // 🌟 Saves as NULL if empty, avoiding unique constraint
        passwordHash: hashedPassword,
        isPhoneVerified: false,
        isEmailVerified: false,
        isActive: true
      }
    });

    // Generate JWT token
    const jwt = require('jsonwebtoken');
    const token = jwt.sign(
      { guestId: guest.guestId, type: 'platform_guest' },
      process.env.JWT_SECRET || 'your-secret-key',
      { expiresIn: '7d' }
    );

    return res.status(201).json({
      success: true,
      message: 'Account created successfully!',
      data: {
        guest: {
          guestId: guest.guestId,
          fullName: guest.fullName,
          phone: guest.phone,
          email: guest.email
        },
        token
      }
    });
  } catch (error: any) {
    console.error('❌ Registration Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
});

// ============================================================
// 🌟 7. PUBLIC GUEST LOGIN
// ============================================================
router.post('/auth/login', async (req: any, res: Response) => {
  try {
    const { phone, password } = req.body;

    if (!phone || !password) {
      return res.status(400).json({ 
        success: false, 
        message: 'Phone and password are required' 
      });
    }

    // Find guest by phone
    const guest = await prisma.platformGuest.findUnique({
      where: { phone: phone.trim() }
    });

    if (!guest) {
      return res.status(401).json({ 
        success: false, 
        message: 'Invalid phone number or password' 
      });
    }

    if (!guest.isActive) {
      return res.status(403).json({ 
        success: false, 
        message: 'Your account has been deactivated. Please contact support.' 
      });
    }

    // Verify password
    const bcrypt = require('bcryptjs');
    const isValidPassword = await bcrypt.compare(password, guest.passwordHash);

    if (!isValidPassword) {
      return res.status(401).json({ 
        success: false, 
        message: 'Invalid phone number or password' 
      });
    }

    // Generate JWT token
    const jwt = require('jsonwebtoken');
    const token = jwt.sign(
      { guestId: guest.guestId, type: 'platform_guest' },
      process.env.JWT_SECRET || 'your-secret-key',
      { expiresIn: '7d' }
    );

    return res.json({
      success: true,
      message: 'Login successful!',
      data: {
        guest: {
          guestId: guest.guestId,
          fullName: guest.fullName,
          phone: guest.phone,
          email: guest.email
        },
        token
      }
    });
  } catch (error: any) {
    console.error('❌ Login Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
});



export default router;
