import { Request, Response } from 'express';
import * as roomTypeService from './room-type.service';
import { AuthRequest } from '../../shared/middleware/auth.middleware';
import { safePagination } from '../../shared/utils/pagination';

const getParamId = (req: Request): number => {
  const id = req.params.id;
  if (typeof id !== 'string') {
    throw new Error('Invalid ID parameter');
  }
  const parsedId = parseInt(id);
  if (isNaN(parsedId)) {
    throw new Error('Invalid ID format');
  }
  return parsedId;
};

export const createRoomType = async (req: AuthRequest, res: Response) => {
  try {
    // Always the signed-in hotel; any hotel ID sent by the browser is ignored
    if (!req.user?.propertyId) return res.status(400).json({ success: false, message: 'Property ID is required' });
    req.body = { ...req.body, propertyId: req.user.propertyId };

    const roomType = await roomTypeService.createRoomType(req.body);
    return res.status(201).json({
      success: true,
      data: roomType,
    });
  } catch (error: any) {
    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

export const getRoomTypes = async (req: AuthRequest, res: Response) => {
  try {
    const { page, limit } = safePagination(req.query.page, req.query.limit);
    
    // ✅ Use propertyId from user token
    const propertyId = req.user!.propertyId;

    const result = await roomTypeService.getRoomTypes(propertyId, page, limit);
    
    return res.status(200).json({
      success: true,
      data: result.roomTypes,
      pagination: {
        page: result.page,
        limit: result.limit,
        total: result.total,
        totalPages: Math.ceil(result.total / result.limit),
      },
    });
  } catch (error: any) {
    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

export const getRoomTypeById = async (req: AuthRequest, res: Response) => {
  try {
    const roomTypeId = getParamId(req);
    const roomType = await roomTypeService.getRoomTypeById(roomTypeId);

    // ✅ Security check updated to use propertyId
    if (req.user && roomType.propertyId !== req.user.propertyId) {
      return res.status(403).json({
        success: false,
        message: 'You do not have access to this room type',
      });
    }

    return res.status(200).json({
      success: true,
      data: roomType,
    });
  } catch (error: any) {
    return res.status(404).json({
      success: false,
      message: error.message,
    });
  }
};

export const getRoomTypeStats = async (req: AuthRequest, res: Response) => {
  try {
    const roomTypeId = getParamId(req);
    const roomType = await roomTypeService.getRoomTypeById(roomTypeId);
    if (roomType.propertyId !== req.user!.propertyId) {
      return res.status(403).json({ success: false, message: 'You do not have access to this room type' });
    }
    const stats = await roomTypeService.getRoomTypeStats(roomTypeId);
    return res.status(200).json({
      success: true,
      data: stats,
    });
  } catch (error: any) {
    return res.status(404).json({
      success: false,
      message: error.message,
    });
  }
};

export const updateRoomType = async (req: AuthRequest, res: Response) => {
  try {
    const roomTypeId = getParamId(req);
    const roomType = await roomTypeService.getRoomTypeById(roomTypeId);

    // ✅ Security check updated to use propertyId
    if (req.user && roomType.propertyId !== req.user.propertyId) {
      return res.status(403).json({
        success: false,
        message: 'You do not have access to this room type',
      });
    }

    delete req.body?.propertyId; // a room type never moves to another hotel
    const updated = await roomTypeService.updateRoomType(roomTypeId, req.body);
    return res.status(200).json({
      success: true,
      data: updated,
    });
  } catch (error: any) {
    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

export const deleteRoomType = async (req: AuthRequest, res: Response) => {
  try {
    const roomTypeId = getParamId(req);
    const roomType = await roomTypeService.getRoomTypeById(roomTypeId);

    // ✅ Security check updated to use propertyId
    if (req.user && roomType.propertyId !== req.user.propertyId) {
      return res.status(403).json({
        success: false,
        message: 'You do not have access to this room type',
      });
    }

    await roomTypeService.deleteRoomType(roomTypeId);
    return res.status(200).json({
      success: true,
      message: 'Room type deactivated successfully',
    });
  } catch (error: any) {
    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

// 🌟 NEW: Hard Delete Room Type (Permanent deletion for Room Management page)
export const hardDeleteRoomType = async (req: AuthRequest, res: Response) => {
  try {
    const roomTypeId = getParamId(req);
    const roomType = await roomTypeService.getRoomTypeById(roomTypeId);
    
    // Security check
    if (req.user && roomType.propertyId !== req.user.propertyId) {
      return res.status(403).json({ success: false, message: 'You do not have access to this room type' });
    }

    const deleted = await roomTypeService.hardDeleteRoomType(roomTypeId);
    return res.status(200).json({
      success: true,
      data: deleted,
      message: `Room type and ${deleted.roomCount} assigned room(s) permanently deleted. ${deleted.preservedReservationRoomCount} reservation room record(s) retained in history.`,
    });
  } catch (error: any) {
    return res.status(400).json({ success: false, message: error.message });
  }
};
