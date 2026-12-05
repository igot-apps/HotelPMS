import { NextFunction, Router, Response } from 'express';
import { authenticate, AuthRequest, requirePermission, requirePlatformAdmin } from '../../shared/middleware/auth.middleware';
import { idempotency } from '../../shared/middleware/idempotency';
import { getPaymentMode, setPaymentMode } from './payment-mode.service';
import * as withdrawals from './withdrawal.service';

// The idempotency record keeps a fast hash of the body: take the password out of it first.
const hidePassword = (req: any, _res: Response, next: NextFunction) => {
  if (req.body && typeof req.body === 'object' && 'password' in req.body) {
    req.confirmPassword = req.body.password;
    delete req.body.password;
  }
  next();
};
const bodyOf = (req: any) => ({ ...(req.body || {}), password: req.confirmPassword });

const handle = (work: (req: AuthRequest) => Promise<unknown>) => async (req: AuthRequest, res: Response) => {
  try { return res.json({ success: true, data: await work(req) }); }
  catch (error: any) { return res.status(error.statusCode || 500).json({ success: false, message: error.message }); }
};

// Always the signed-in manager's own property, never one supplied by the browser.
export const payoutRoutes = Router();
payoutRoutes.use(authenticate, requirePermission('CanManageBilling'), hidePassword, idempotency);
payoutRoutes.get('/wallet', handle(req => withdrawals.getWallet(req.user!.userId, req.user!.propertyId!, Number(req.query.entryPage) || 1)));
payoutRoutes.post('/check-number', handle(req => withdrawals.checkPayoutNumber(req.user!.userId, req.user!.propertyId!, req.body)));
payoutRoutes.post('/account', handle(req => withdrawals.savePayoutAccount(req.user!.userId, req.user!.propertyId!, bodyOf(req))));
payoutRoutes.post('/withdraw', handle(req => withdrawals.requestWithdrawal(req.user!.userId, req.user!.propertyId!, bodyOf(req), req.get('Idempotency-Key'))));

export const platformPayoutRoutes = Router();
platformPayoutRoutes.use(authenticate, requirePlatformAdmin, hidePassword, idempotency);
platformPayoutRoutes.get('/', handle(() => withdrawals.getPayoutOverview()));
platformPayoutRoutes.put('/paused', handle(req => withdrawals.setPayoutsPaused(req.user!.userId, req.body?.paused)));
platformPayoutRoutes.get('/mode', handle(() => getPaymentMode()));
platformPayoutRoutes.put('/mode', handle(req => setPaymentMode(req.user!.userId, bodyOf(req))));
platformPayoutRoutes.put('/live', handle(req => withdrawals.setLivePayouts(req.user!.userId, bodyOf(req))));
platformPayoutRoutes.post('/adjustments', handle(req => withdrawals.adjustWallet(req.user!.userId, bodyOf(req))));
platformPayoutRoutes.post('/:id/check', handle(req => withdrawals.adminCheck(req.user!.userId, req.params.id)));
platformPayoutRoutes.post('/:id/resend', handle(req => withdrawals.adminResend(req.user!.userId, req.params.id)));
