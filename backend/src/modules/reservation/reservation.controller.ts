import { Request, Response } from 'express';
import * as reservationService from './reservation.service';
import { parseBookingFilters } from './booking-views';
import { updateOccupantDetails } from './recovery.service';
import * as earlyArrival from './early-arrival.service';
import { AuthRequest } from '../../shared/middleware/auth.middleware';
import { safePagination } from '../../shared/utils/pagination';

// 🌟 FIX: Return string (UUID) instead of number
const getParamId = (req: Request): string => {
  const id = req.params.id;
  if (typeof id !== 'string' || id.trim() === '') {
    throw new Error('Invalid ID parameter');
  }
  return id; // 🌟 Return as string (UUID), no parseInt!
};

export const createReservation = async (req: AuthRequest, res: Response) => {
  try {
    if (req.user) {
      req.body.propertyId = req.user.propertyId;
    }
    if (req.user) {
      req.body.staffId = req.user.userId;
    }
    const reservation = await reservationService.createReservation(req.body);
    return res.status(201).json({ success: true, data: reservation });
  } catch (error: any) {
    return res.status(error.statusCode || 400).json({ success: false, message: error.message, code: error.code });
  }
};

export const getReservations = async (req: AuthRequest, res: Response) => {
  try {
    const { page, limit } = safePagination(req.query.page, req.query.limit);
    // Always the signed-in hotel; any hotel ID sent by the browser is ignored.
    const result = await reservationService.getReservations(req.user!.propertyId, parseBookingFilters(req.query), page, limit);
    return res.status(200).json({
      success: true,
      data: result.reservations,
      pagination: {
        page: result.page,
        limit: result.limit,
        total: result.total,
        totalPages: Math.ceil(result.total / result.limit),
      },
    });
  } catch (error: any) {
    return res.status(400).json({ success: false, message: error.message });
  }
};

export const getViewCounts = async (req: AuthRequest, res: Response) => {
  try {
    return res.status(200).json({ success: true, data: await reservationService.getViewCounts(req.user!.propertyId) });
  } catch (error: any) {
    return res.status(400).json({ success: false, message: error.message });
  }
};

export const getReservationById = async (req: AuthRequest, res: Response) => {
  try {
    const reservationId = getParamId(req);
    const reservation = await reservationService.getReservationById(reservationId);
    if (req.user && reservation.propertyId !== req.user.propertyId) {
      return res.status(403).json({ success: false, message: 'You do not have access to this reservation' });
    }
    return res.status(200).json({ success: true, data: reservation });
  } catch (error: any) {
    return res.status(404).json({ success: false, message: error.message });
  }
};

export const updateReservation = async (req: AuthRequest, res: Response) => {
  try {
    const reservationId = getParamId(req);
    const reservation = await reservationService.getReservationById(reservationId);
    if (req.user && reservation.propertyId !== req.user.propertyId) {
      return res.status(403).json({ success: false, message: 'You do not have access to this reservation' });
    }
    const updated = await reservationService.updateReservation(reservationId, req.body, { userId: req.user!.userId, propertyId: req.user!.propertyId });
    return res.status(200).json({ success: true, data: updated });
  } catch (error: any) {
    return res.status(400).json({ success: false, message: error.message });
  }
};

export const cancelReservation = async (req: AuthRequest, res: Response) => {
  try {
    const reservationId = getParamId(req);
    const reservation = await reservationService.getReservationById(reservationId);
    if (req.user && reservation.propertyId !== req.user.propertyId) {
      return res.status(403).json({ success: false, message: 'You do not have access to this reservation' });
    }
    const cancelled = await reservationService.cancelReservation(reservationId, { userId: req.user!.userId, propertyId: req.user!.propertyId }, req.body?.reason);
    return res.status(200).json({ success: true, data: cancelled });
  } catch (error: any) {
    return res.status(400).json({ success: false, message: error.message });
  }
};

export const refundReservation = async (req: AuthRequest, res: Response) => {
  try {
    const reservationId = getParamId(req);
    const reservation = await reservationService.getReservationById(reservationId);
    if (req.user && reservation.propertyId !== req.user.propertyId) {
      return res.status(403).json({ success: false, message: 'You do not have access to this reservation' });
    }

    const payments = await reservationService.refundReservation(reservationId);
    return res.status(200).json({
      success: true,
      data: payments,
      message: 'Reservation refund recorded successfully',
    });
  } catch (error: any) {
    return res.status(400).json({ success: false, message: error.message });
  }
};

export const checkInGuest = async (req: AuthRequest, res: Response) => {
  try {
    const reservationId = getParamId(req);
    const reservation = await reservationService.getReservationById(reservationId);
    if (req.user && reservation.propertyId !== req.user.propertyId) {
      return res.status(403).json({ success: false, message: 'You do not have access to this reservation' });
    }
    const checkedIn = await reservationService.checkInGuest(reservationId, { userId: req.user!.userId, propertyId: req.user!.propertyId });
    return res.status(200).json({ success: true, data: checkedIn, message: 'Guest checked in successfully' });
  } catch (error: any) {
    return res.status(error.statusCode || 400).json({ success: false, message: error.message, code: error.code, details: error.details });
  }
};

export const checkOutGuest = async (req: AuthRequest, res: Response) => {
  try {
    const reservationId = getParamId(req);
    const reservation = await reservationService.getReservationById(reservationId);
    if (req.user && reservation.propertyId !== req.user.propertyId) {
      return res.status(403).json({ success: false, message: 'You do not have access to this reservation' });
    }
    const checkedOut = await reservationService.checkOutGuest(reservationId, { userId: req.user!.userId, propertyId: req.user!.propertyId }, req.body?.overrideReason);
    return res.status(200).json({ success: true, data: checkedOut, message: 'Guest checked out successfully' });
  } catch (error: any) {
    return res.status(400).json({ success: false, message: error.message });
  }
};

export const getReservationsByDateRange = async (req: AuthRequest, res: Response) => {
  try {
    const { fromDate, toDate } = req.query;
    if (!fromDate || !toDate) {
      return res.status(400).json({ success: false, message: 'fromDate and toDate are required' });
    }
    const reservations = await reservationService.getReservationsByDateRange(
      req.user!.propertyId, // always the signed-in hotel
      fromDate as string,
      toDate as string
    );
    return res.status(200).json({ success: true, data: reservations, count: reservations.length });
  } catch (error: any) {
    return res.status(400).json({ success: false, message: error.message });
  }
};

export const getReservationStats = async (req: AuthRequest, res: Response) => {
  try {
    const reservationId = getParamId(req);
    const reservation = await reservationService.getReservationById(reservationId);
    if (reservation.propertyId !== req.user!.propertyId) {
      return res.status(403).json({ success: false, message: 'You do not have access to this reservation' });
    }
    const stats = await reservationService.getReservationStats(reservationId);
    return res.status(200).json({ success: true, data: stats });
  } catch (error: any) {
    return res.status(404).json({ success: false, message: error.message });
  }
};

export const updateReservationRoomStatus = async (req: AuthRequest, res: Response) => {
  try {
    const reservationRoomId = req.params.reservationRoomId as string;
    const status = req.body.status as string;
    const occupantName = req.body.occupantName as string | undefined;
    const occupantPhone = req.body.occupantPhone as string | undefined;

    if (occupantPhone !== undefined && typeof occupantPhone !== 'string') {
      return res.status(400).json({ success: false, message: 'Occupant phone number must be text.' });
    }
    if (status === 'CheckedIn' && (typeof occupantName !== 'string' || !occupantName.trim())) {
      return res.status(400).json({ success: false, message: 'Occupant name is required to check in a room.' });
    }

    if (!['Reserved', 'CheckedIn', 'CheckedOut', 'Cancelled'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid status. Must be Reserved, CheckedIn, CheckedOut, or Cancelled.' });
    }

    const parsedRoomId = parseInt(reservationRoomId);
    if (isNaN(parsedRoomId)) {
      return res.status(400).json({ success: false, message: 'Invalid reservation room ID' });
    }

    const updatedRoom = await reservationService.updateReservationRoomStatus(
      parsedRoomId,
      status,
      occupantName,
      occupantPhone,
      { userId: req.user!.userId, propertyId: req.user!.propertyId },
      req.body.overrideReason,
      req.body.duplicateOccupantConfirmation,
      req.body.uncleanRoomConfirmed,
      req.body.departureNote,
      req.body.sameOccupantReason,
    );

    return res.status(200).json({ success: true, data: updatedRoom, message: `Room status updated to ${status}` });
  } catch (error: any) {
    return res.status(error.statusCode || 400).json({ success: false, message: error.message, code: error.code, details: error.details });
  }
};

export const extendReservationRoom = async (req: AuthRequest, res: Response) => {
  try {
    // 🌟 FIX: Explicitly cast the URL param to a string to satisfy TypeScript
    const reservationRoomIdStr = req.params.reservationRoomId as string;
    const reservationRoomId = parseInt(reservationRoomIdStr);
    
    const { newCheckOutDate } = req.body;

    if (isNaN(reservationRoomId)) {
      return res.status(400).json({ success: false, message: 'Invalid reservation room ID' });
    }

    if (!newCheckOutDate) {
      return res.status(400).json({ success: false, message: 'New departure date is required' });
    }

    const updatedRoom = await reservationService.extendReservationRoom(
      reservationRoomId,
      newCheckOutDate,
      { userId: req.user!.userId, propertyId: req.user!.propertyId },
      req.body.reason,
    );

    return res.status(200).json({
      success: true,
      data: updatedRoom,
      message: 'Stay extended successfully',
    });
  } catch (error: any) {
    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

const earlyArrivalAction = (work: (stayId: number, actor: { userId: number; propertyId: number }, body: any) => Promise<any>) =>
  async (req: AuthRequest, res: Response) => {
    try {
      return res.json({ success: true, data: await work(Number(req.params.reservationRoomId), { userId: req.user!.userId, propertyId: req.user!.propertyId }, req.body || {}) });
    } catch (error: any) {
      return res.status(error.statusCode || 400).json({ success: false, message: error.message, code: error.code, details: error.details });
    }
  };
export const previewEarlyArrival = earlyArrivalAction(earlyArrival.previewEarlyArrival);
export const confirmEarlyArrival = earlyArrivalAction(earlyArrival.confirmEarlyArrival);
export const previewUndoEarlyArrival = earlyArrivalAction(earlyArrival.previewUndoEarlyArrival);
export const undoEarlyArrival = earlyArrivalAction(earlyArrival.undoEarlyArrival);

export const updateOccupantName = async (req: AuthRequest, res: Response) => {
  try {
    const reservationRoomIdStr = req.params.reservationRoomId as string;
    const reservationRoomId = parseInt(reservationRoomIdStr);
    const { occupantName, occupantPhone } = req.body;

    if (isNaN(reservationRoomId)) {
      return res.status(400).json({ success: false, message: 'Invalid reservation room ID' });
    }

    if (typeof occupantName !== 'string' || occupantName.trim() === '') {
      return res.status(400).json({ success: false, message: 'Occupant name is required' });
    }
    if (occupantPhone !== undefined && typeof occupantPhone !== 'string') {
      return res.status(400).json({ success: false, message: 'Occupant phone number must be text.' });
    }
    const updatedRoom = await updateOccupantDetails(reservationRoomId, { userId: req.user!.userId, propertyId: req.user!.propertyId }, { occupantName, occupantPhone, duplicateOccupantConfirmation: req.body.duplicateOccupantConfirmation, sameOccupantReason: req.body.sameOccupantReason });

    return res.status(200).json({
      success: true,
      data: updatedRoom,
      message: 'Occupant details updated successfully',
    });
  } catch (error: any) {
    return res.status(error.statusCode || 400).json({ success: false, message: error.message, code: error.code, details: error.details });
  }
};

export const updateGuestPresence = async (req: AuthRequest, res: Response) => {
  try {
    const reservationRoomId = parseInt(req.params.reservationRoomId as string);
    const { action, expectedReturnAt } = req.body;
    if (Number.isNaN(reservationRoomId)) {
      return res.status(400).json({ success: false, message: 'Invalid reservation room ID' });
    }
    if (action !== 'out' && action !== 'returned') {
      return res.status(400).json({ success: false, message: 'Action must be "out" or "returned".' });
    }
    if (expectedReturnAt !== undefined && typeof expectedReturnAt !== 'string') {
      return res.status(400).json({ success: false, message: 'Expected return time must be a date and time.' });
    }

    const updatedRoom = await reservationService.updateGuestPresence(
      reservationRoomId,
      action,
      req.user!.userId,
      req.user!.propertyId,
      expectedReturnAt
    );
    return res.status(200).json({ success: true, data: updatedRoom, message: 'Guest presence updated.' });
  } catch (error: any) {
    return res.status(400).json({ success: false, message: error.message });
  }
};
