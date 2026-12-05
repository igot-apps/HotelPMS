import { atProperty } from '../../shared/utils/property-access';
import { idempotency } from '../../shared/middleware/idempotency';
   import { Router } from 'express';
   import { authenticate, AuthRequest } from '../../shared/middleware/auth.middleware';
   import { prisma } from '../../shared/utils/prisma';
   import { getDashboardGlance } from './glance.service';
   import { getOwedAfterCheckout } from './owed-after-checkout.service';
   import { getMyDay } from './my-day.service';
   import { getArrivalsDue } from './arrivals-due.service';
   import { cashReconciliation, cashReconciliationRange, recordCashCount, recordCashCountIssue, cancelCashCount } from '../reports/cash-reconciliation.service';
   import * as cashDesk from '../reports/cash-desk.service';
   import { notifyCashCountIssue } from '../notifications/push-events';
   import * as dashboardController from './dashboard.controller';

   // 🚨 TRACKING BEACON
   console.log('🚨🚨🚨 DASHBOARD ROUTES FILE IS LOADING 🚨🚨🚨');

   const router = Router();
   router.use(authenticate);
   router.use(idempotency); // cash counts are saved once even if sent twice
   router.get('/overview', dashboardController.getOperationalOverview);
   // Today's key figures with the rows behind each one (front desk staff of the user's hotel).
   router.get('/glance', async (req: AuthRequest, res) => {
     try {
       const user = req.user as any;
       const account = await prisma.user.findFirst({ where: { userId: user.userId, ...atProperty(user.propertyId), isActive: true }, include: { role: true } });
       if (!account || !['Manager', 'Receptionist'].includes(account.role.roleName)) return res.status(403).json({ success: false, message: 'Front desk staff required.' });
       return res.json({ success: true, data: await getDashboardGlance(user.propertyId, account.role.roleName) });
     } catch (error: any) {
       return res.status(400).json({ success: false, message: error.message || 'Could not load today\'s figures.' });
     }
   });

   // Guests who checked out still owing money, for follow-up (front desk staff of the user's hotel).
   router.get('/owed-after-checkout', async (req: AuthRequest, res) => {
     try {
       const user = req.user as any;
       const account = await prisma.user.findFirst({ where: { userId: user.userId, ...atProperty(user.propertyId), isActive: true }, include: { role: true } });
       if (!account || !['Manager', 'Receptionist'].includes(account.role.roleName)) return res.status(403).json({ success: false, message: 'Front desk staff required.' });
       const page = Number(req.query.page || 1);
       const limit = Number(req.query.limit || 20);
       if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) || limit < 1 || limit > 50) return res.status(400).json({ success: false, message: 'Invalid pagination.' });
       return res.json({ success: true, data: await getOwedAfterCheckout(user.propertyId, page, limit) });
     } catch {
       return res.status(400).json({ success: false, message: 'Could not load guests who still owe money.' });
     }
   });

   // Arrivals due today (past check-in time) or earlier that are still not checked in: the header reminder.
   router.get('/arrivals-due', async (req: AuthRequest, res) => {
     try {
       const user = req.user as any;
       const account = await prisma.user.findFirst({ where: { userId: user.userId, ...atProperty(user.propertyId), isActive: true }, include: { role: true } });
       if (!account || !['Manager', 'Receptionist'].includes(account.role.roleName)) return res.status(403).json({ success: false, message: 'Front desk staff required.' });
       return res.json({ success: true, data: await getArrivalsDue(user.propertyId) });
     } catch {
       return res.status(400).json({ success: false, message: 'Could not load arrivals waiting for check-in.' });
     }
   });

   // What the signed-in staff member handled today (their own figures only).
   router.get('/my-day', async (req: AuthRequest, res) => {
     try {
       const user = req.user as any;
       const account = await prisma.user.findFirst({ where: { userId: user.userId, ...atProperty(user.propertyId), isActive: true }, include: { role: true } });
       if (!account || !['Manager', 'Receptionist'].includes(account.role.roleName)) return res.status(403).json({ success: false, message: 'Front desk staff required.' });
       return res.json({ success: true, data: await getMyDay(user.userId, user.propertyId) });
     } catch {
       return res.status(400).json({ success: false, message: 'Could not load your figures for today.' });
     }
   });

   // End-of-day cash: managers see everyone and hotel totals; receptionists see only their own cash.
   router.get('/cash', async (req: AuthRequest, res) => {
     try {
       const actor = { userId: req.user!.userId, propertyId: req.user!.propertyId };
       // A period (from … to) gives the per-day summary; a single date gives the detailed day view.
       if (req.query.from && req.query.to && req.query.from !== req.query.to) return res.json({ success: true, data: await cashReconciliationRange(actor, req.query.from, req.query.to) });
       return res.json({ success: true, data: await cashReconciliation(actor, req.query.date || req.query.from) });
     } catch (error: any) {
       return res.status(error.statusCode || 400).json({ success: false, message: error.statusCode ? error.message : 'Could not load the cash reconciliation.' });
     }
   });
   router.post('/cash-counts', async (req: AuthRequest, res) => {
     try {
       return res.status(201).json({ success: true, data: await recordCashCount({ userId: req.user!.userId, propertyId: req.user!.propertyId }, req.body) });
     } catch (error: any) {
       return res.status(error.statusCode || 400).json({ success: false, message: error.message || 'Could not save the cash count.' });
     }
   });
   router.post('/cash-counts/:id/cancel', async (req: AuthRequest, res) => {
     try {
       return res.json({ success: true, data: await cancelCashCount({ userId: req.user!.userId, propertyId: req.user!.propertyId }, req.params.id) });
     } catch (error: any) {
       return res.status(error.statusCode || 400).json({ success: false, message: error.message || 'Could not cancel the cash count.' });
     }
   });
   router.post('/cash-count-issues', async (req: AuthRequest, res) => {
     try {
       const actor = { userId: req.user!.userId, propertyId: req.user!.propertyId };
       const issue = await recordCashCountIssue(actor, req.body);
       void notifyCashCountIssue(actor, { issueId: issue.cashCountIssueId, staffUserId: issue.staffUserId, businessDate: issue.date, reason: issue.reason }).catch(() => {});
       return res.status(201).json({ success: true, data: issue });
     } catch (error: any) {
       return res.status(error.statusCode || 400).json({ success: false, message: error.message || 'Could not record the pending cash count.' });
     }
   });

   // Cash taken from the desk (with linked reversals) and notes between shifts.
   const desk = (work: (actor: { userId: number; propertyId: number }, req: AuthRequest) => Promise<unknown>, status = 200) => async (req: AuthRequest, res: any) => {
     try { return res.status(status).json({ success: true, data: await work({ userId: req.user!.userId, propertyId: req.user!.propertyId }, req) }); }
     catch (error: any) { return res.status(error.statusCode || 400).json({ success: false, message: error.statusCode ? error.message : 'Could not save. Try again.' }); }
   };
   router.post('/cash-paid-outs', desk((actor, req) => cashDesk.payOutCash(actor, req.body), 201));
   router.post('/cash-paid-outs/:id/reverse', desk((actor, req) => cashDesk.reverseCashPaidOut(actor, req.params.id, req.body), 201));
   router.get('/shift-notes', desk(actor => cashDesk.listShiftNotes(actor)));
   router.post('/shift-notes', desk((actor, req) => cashDesk.addShiftNote(actor, req.body), 201));
   router.post('/shift-notes/:id/acknowledge', desk((actor, req) => cashDesk.acknowledgeShiftNote(actor, req.params.id)));

   export default router;
