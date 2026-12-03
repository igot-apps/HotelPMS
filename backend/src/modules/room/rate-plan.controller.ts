import { Request, Response } from 'express';
import * as ratePlanService from './rate-plan.service';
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

export const createRatePlan = async (req: AuthRequest, res: Response) => {
  try {
    // Always the signed-in hotel; any hotel ID sent by the browser is ignored
    if (!req.user?.propertyId) return res.status(400).json({ success: false, message: 'Property ID is required' });
    req.body = { ...req.body, propertyId: req.user.propertyId };

    const ratePlan = await ratePlanService.createRatePlan(req.body);
    return res.status(201).json({
      success: true,
      data: ratePlan,
    });
  } catch (error: any) {
    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

export const getRatePlans = async (req: AuthRequest, res: Response) => {
  try {
    const { page, limit } = safePagination(req.query.page, req.query.limit);
    
    // Always the signed-in hotel; any hotel ID sent by the browser is ignored
    const propertyId = req.user!.propertyId;
      
    const roomTypeId = req.query.roomTypeId
      ? parseInt(req.query.roomTypeId as string)
      : undefined;

    // ✅ Removed tenantId
    const result = await ratePlanService.getRatePlans(
      propertyId,
      roomTypeId,
      page,
      limit
    );

    return res.status(200).json({
      success: true,
      data: result.ratePlans,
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

export const getRatePlanById = async (req: AuthRequest, res: Response) => {
  try {
    const ratePlanId = getParamId(req);
    const ratePlan = await ratePlanService.getRatePlanById(ratePlanId);

    // ✅ Security check updated to use propertyId
    if (req.user && ratePlan.propertyId !== req.user.propertyId) {
      return res.status(403).json({
        success: false,
        message: 'You do not have access to this rate plan',
      });
    }

    return res.status(200).json({
      success: true,
      data: ratePlan,
    });
  } catch (error: any) {
    return res.status(404).json({
      success: false,
      message: error.message,
    });
  }
};

export const updateRatePlan = async (req: AuthRequest, res: Response) => {
  try {
    const ratePlanId = getParamId(req);
    const ratePlan = await ratePlanService.getRatePlanById(ratePlanId);

    // ✅ Security check updated to use propertyId
    if (req.user && ratePlan.propertyId !== req.user.propertyId) {
      return res.status(403).json({
        success: false,
        message: 'You do not have access to this rate plan',
      });
    }

    delete req.body?.propertyId; // a rate plan never moves to another hotel
    const updated = await ratePlanService.updateRatePlan(ratePlanId, req.body);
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

export const deleteRatePlan = async (req: AuthRequest, res: Response) => {
  try {
    const ratePlanId = getParamId(req);
    const ratePlan = await ratePlanService.getRatePlanById(ratePlanId);

    // ✅ Security check updated to use propertyId
    if (req.user && ratePlan.propertyId !== req.user.propertyId) {
      return res.status(403).json({
        success: false,
        message: 'You do not have access to this rate plan',
      });
    }

    await ratePlanService.deleteRatePlan(ratePlanId);
    return res.status(200).json({
      success: true,
      message: 'Rate plan deactivated successfully',
    });
  } catch (error: any) {
    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};
