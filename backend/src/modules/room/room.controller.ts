import { Request, Response } from 'express';
import * as roomService from './room.service';
import { AuthRequest } from '../../shared/middleware/auth.middleware';
import { safePagination } from '../../shared/utils/pagination';

const getParamId = (req: Request): number => {
  const id = req.params.id;
  if (typeof id !== 'string') throw new Error('Invalid ID parameter');
  const parsedId = parseInt(id);
  if (isNaN(parsedId)) throw new Error('Invalid ID format');
  return parsedId;
};

export const createRoom = async (req: AuthRequest, res: Response) => {
  try {
    // 🚨 CRITICAL: Force the propertyId to the logged-in user's propertyId
    if (req.user?.propertyId) {
      req.body.propertyId = req.user.propertyId;
    }
    
    if (!req.body.propertyId) {
      return res.status(400).json({ success: false, message: 'Property ID is required' });
    }

    const room = await roomService.createRoom(req.body);
    return res.status(201).json({ success: true, data: room });
  } catch (error: any) {
    return res.status(400).json({ success: false, message: error.message });
  }
};

export const getRooms = async (req: AuthRequest, res: Response) => {
  try {
    const { page, limit } = safePagination(req.query.page, req.query.limit);
    
    // 🚨 CRITICAL FIX: Force the propertyId from the logged-in user's token!
    // This ensures a manager ONLY sees their own hotel's rooms.
    const propertyId = req.user?.propertyId 
      ? req.user.propertyId 
      : (req.query.propertyId ? parseInt(req.query.propertyId as string) : undefined);

    const roomTypeId = req.query.roomTypeId ? parseInt(req.query.roomTypeId as string) : undefined;
    const operationalStatus = req.query.status as string | undefined;

    const result = await roomService.getRooms(
      propertyId,
      roomTypeId,
      operationalStatus,
      page,
      limit
    );

    return res.status(200).json({
      success: true,
      data: result.rooms,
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

export const getRoomById = async (req: AuthRequest, res: Response) => {
  try {
    const roomId = getParamId(req);
    const room = await roomService.getRoomById(roomId);

    // ✅ Security check updated to use propertyId
    if (req.user?.propertyId && room.propertyId !== req.user.propertyId) {
      return res.status(403).json({ success: false, message: 'You do not have access to this room' });
    }

    return res.status(200).json({ success: true, data: room });
  } catch (error: any) {
    return res.status(404).json({ success: false, message: error.message });
  }
};

export const getAvailableRooms = async (req: AuthRequest, res: Response) => {
  try {
    const { checkInDate, checkOutDate, roomTypeId } = req.query;
    
    if (!checkInDate || !checkOutDate) {
      return res.status(400).json({ success: false, message: 'Arrival and departure dates are required' });
    }

    // 🚨 CRITICAL FIX: Force the propertyId from the logged-in user's token!
    const propertyId = req.user?.propertyId 
      ? req.user.propertyId 
      : (req.query.propertyId ? parseInt(req.query.propertyId as string) : undefined);

    if (!propertyId) {
      return res.status(400).json({ success: false, message: 'Property ID is required' });
    }

    const availableRooms = await roomService.getAvailableRooms(
      propertyId,
      checkInDate as string,
      checkOutDate as string,
      roomTypeId ? parseInt(roomTypeId as string) : undefined
    );

    return res.status(200).json({ success: true, data: availableRooms, count: availableRooms.length });
  } catch (error: any) {
    return res.status(400).json({ success: false, message: error.message });
  }
};

export const updateRoom = async (req: AuthRequest, res: Response) => {
  try {
    const roomId = getParamId(req);
    const room = await roomService.getRoomById(roomId);

    // ✅ Security check updated to use propertyId
    if (req.user?.propertyId && room.propertyId !== req.user.propertyId) {
      return res.status(403).json({ success: false, message: 'You do not have access to this room' });
    }

    delete req.body?.propertyId; // a room never moves to another hotel
    const updated = await roomService.updateRoom(roomId, req.body, { userId: req.user!.userId, propertyId: room.propertyId });
    return res.status(200).json({ success: true, data: updated });
  } catch (error: any) {
    return res.status(400).json({ success: false, message: error.message });
  }
};

// Bookings that would be affected by taking this room out of use (a warning only; maintenance is never blocked).
export const getUpcomingBookings = async (req: AuthRequest, res: Response) => {
  try {
    const roomId = getParamId(req);
    const room = await roomService.getRoomById(roomId);
    if (!req.user?.propertyId || room.propertyId !== req.user.propertyId) return res.status(403).json({ success: false, message: 'You do not have access to this room' });
    return res.status(200).json({ success: true, data: await roomService.upcomingBookings(roomId, req.user.propertyId) });
  } catch (error: any) {
    return res.status(400).json({ success: false, message: error.message });
  }
};

export const updateRoomStatus = async (req: AuthRequest, res: Response) => {
  try {
    const roomId = getParamId(req);
    const { operationalStatus, housekeepingStatus, maintenanceReason } = req.body;

    if (!operationalStatus) {
      return res.status(400).json({ success: false, message: 'Operational status is required' });
    }

    const room = await roomService.getRoomById(roomId);

    // ✅ Security check updated to use propertyId
    if (req.user?.propertyId && room.propertyId !== req.user.propertyId) {
      return res.status(403).json({ success: false, message: 'You do not have access to this room' });
    }

    const updated = await roomService.updateRoomStatus(roomId, operationalStatus, housekeepingStatus, maintenanceReason, { userId: req.user!.userId, propertyId: room.propertyId });
    return res.status(200).json({ success: true, data: updated });
  } catch (error: any) {
    return res.status(400).json({ success: false, message: error.message });
  }
};

export const deleteRoom = async (req: AuthRequest, res: Response) => {
  try {
    const roomId = getParamId(req);
    const room = await roomService.getRoomById(roomId);

    // ✅ Security check updated to use propertyId
    if (req.user?.propertyId && room.propertyId !== req.user.propertyId) {
      return res.status(403).json({ success: false, message: 'You do not have access to this room' });
    }

    await roomService.deleteRoom(roomId);
    return res.status(200).json({ success: true, message: 'Room deactivated successfully' });
  } catch (error: any) {
    return res.status(400).json({ success: false, message: error.message });
  }
};

// 🌟 NEW: Hard Delete Room (Permanent deletion for Room Management page)
export const hardDeleteRoom = async (req: AuthRequest, res: Response) => {
  try {
    const roomId = getParamId(req);
    const room = await roomService.getRoomById(roomId);
    
    // Security check
    if (req.user?.propertyId && room.propertyId !== req.user.propertyId) {
      return res.status(403).json({ success: false, message: 'You do not have access to this room' });
    }
    
    // Safety check: Prevent deleting rooms with active reservations
    if (room.reservationRooms && room.reservationRooms.length > 0) {
      return res.status(400).json({ 
        success: false, 
        message: 'Cannot permanently delete a room with active or past reservations. Please use "Maintenance" status instead, or remove the reservation links first.' 
      });
    }
    
    // Permanent deletion
    await roomService.hardDeleteRoom(roomId);
    return res.status(200).json({ success: true, message: 'Room permanently deleted' });
  } catch (error: any) {
    return res.status(400).json({ success: false, message: error.message });
  }
};
