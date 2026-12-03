import { NextFunction, Response, Router } from 'express';
import {
  createProperty,
  getProperties,
  getPropertyById,
  getAllActiveProperties, // ✅ CHANGED: Replaced getPropertiesByTenant
  getPropertyStats,
  updateProperty,
  deleteProperty,
} from './property.controller';
import { authenticate, AuthRequest } from '../../shared/middleware/auth.middleware';
import { atProperty } from '../../shared/utils/property-access';
import { requirePermission } from '../../shared/middleware/auth.middleware';
import { prisma } from '../../shared/utils/prisma';

const router = Router();

// Hotel settings (prices, policies, payment keys) are for managers only. Checked against the database, not the token.
const managerOnly = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const user = req.user?.propertyId ? await prisma.user.findFirst({ where: { userId: req.user.userId, isActive: true, ...atProperty(req.user.propertyId) }, select: { role: { select: { roleName: true } } } }) : null;
    if (user?.role.roleName !== 'Manager') return res.status(403).json({ success: false, message: 'Only a manager can change hotel settings.' });
    return next();
  } catch { return res.status(500).json({ success: false, message: 'Could not check your access. Please try again.' }); }
};

// All routes require authentication
router.use(authenticate);

// Property routes
router.post('/', createProperty);
router.get('/', getProperties);

// ✅ CHANGED: Replaced /tenant/:id with /active
router.get('/active', getAllActiveProperties); 

router.patch('/housekeeping', requirePermission('CanManageStaffAndRoles'), async (req: import('../../shared/middleware/auth.middleware').AuthRequest, res) => {
  if (typeof req.body?.enabled !== 'boolean' || !req.user?.propertyId) return res.status(400).json({ success: false, message: 'Choose whether Housekeeping is on or off.' });
  try {
    const manager = await prisma.user.findUnique({ where: { userId: req.user.userId }, select: { role: { select: { roleName: true } } } });
    if (manager?.role.roleName !== 'Manager') return res.status(403).json({ success: false, message: 'Only a manager can change this setting.' });
    const property = await prisma.$transaction(async tx => {
      const old = await tx.property.findUnique({ where: { propertyId: req.user!.propertyId }, select: { housekeepingEnabled: true } });
      const updated = await tx.property.update({ where: { propertyId: req.user!.propertyId }, data: { housekeepingEnabled: req.body.enabled }, select: { housekeepingEnabled: true } });
      if (old?.housekeepingEnabled !== req.body.enabled) await tx.auditLog.create({ data: { propertyId: req.user!.propertyId, userId: req.user!.userId, entityType: 'Property', action: 'HousekeepingSettingChanged', oldData: { propertyId: req.user!.propertyId, enabled: old?.housekeepingEnabled }, newData: { propertyId: req.user!.propertyId, enabled: req.body.enabled } } });
      return updated;
    });
    return res.json({ success: true, data: property });
  } catch { return res.status(500).json({ success: false, message: 'Could not update Housekeeping. Please try again.' }); }
});

router.get('/:id', getPropertyById);
router.get('/:id/stats', getPropertyStats);
router.put('/:id', managerOnly, updateProperty);
router.delete('/:id', deleteProperty);

export default router;
