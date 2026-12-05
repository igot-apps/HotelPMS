import { Router } from 'express';
import { authenticate, requirePermission } from '../../shared/middleware/auth.middleware';
import { idempotency } from '../../shared/middleware/idempotency';
import * as reservationController from './reservation.controller';
import * as recovery from './recovery.service';
import * as approvals from './correction-approval.service';
import * as inbox from './approval-inbox.service';
import * as refunds from './refund.service';
import { notifyRefundRecorded } from '../notifications/push-events';
import * as refundQueue from './refund-inbox.service';
import * as charges from './charges.service';
import * as guests from './guests.service';
import * as receipts from './receipt.service';
import * as lateEntry from './late-entry.service';
import * as simulation from './refund-simulation.service';
import * as checkoutAlertsService from './checkout-alerts.service';
import { AuthRequest } from '../../shared/middleware/auth.middleware';

const router = Router();

// All routes require authentication
router.use(authenticate);
router.use(idempotency); // a save sent twice (lost reply on a weak signal) is only done once

const actor = (req: AuthRequest) => ({ userId: req.user!.userId, propertyId: req.user!.propertyId });
// Checkout reminders (due soon / due / overdue) and departure verification
router.get('/checkout-alerts', async (req: AuthRequest, res) => {
  try { return res.json({ success: true, data: await checkoutAlertsService.checkoutAlerts(actor(req)) }); }
  catch (error: any) { return res.status(error.statusCode || 400).json({ success: false, message: error.message }); }
});
router.post('/rooms/:reservationRoomId/verify-departure', async (req: AuthRequest, res) => {
  try { return res.json({ success: true, data: await checkoutAlertsService.verifyDeparture(actor(req), Number(req.params.reservationRoomId), req.body || {}) }); }
  catch (error: any) { return res.status(error.statusCode || 400).json({ success: false, message: error.message }); }
});
router.get('/refund-simulation/settings', async (req: AuthRequest, res) => {
  try { return res.json({ success: true, data: await simulation.refundSimulationSettings(actor(req)) }); }
  catch (error: any) { return res.status(error.statusCode || 400).json({ success: false, message: error.message }); }
});
router.put('/refund-simulation/settings', async (req: AuthRequest, res) => {
  try { return res.json({ success: true, data: await simulation.setRefundSimulationSettings(actor(req), req.body.enabled) }); }
  catch (error: any) { return res.status(error.statusCode || 400).json({ success: false, message: error.message }); }
});
router.get('/refund-inbox/count', async (req: AuthRequest, res) => {
  try { return res.json({ success: true, data: await refundQueue.refundInboxCount(actor(req)) }); }
  catch (error: any) { return res.status(error.statusCode || 400).json({ success: false, message: error.message }); }
});
router.get('/refund-inbox', async (req: AuthRequest, res) => {
  try { return res.json({ success: true, data: await refundQueue.refundInbox(actor(req), req.query) }); }
  catch (error: any) { return res.status(error.statusCode || 400).json({ success: false, message: error.message }); }
});
router.get('/:id/refunds', async (req: AuthRequest, res) => {
  try { return res.json({ success: true, data: await refunds.refundOverview(actor(req), String(req.params.id)) }); }
  catch (error: any) { return res.status(error.statusCode || 400).json({ success: false, message: error.message }); }
});
router.post('/:id/refund-requests', async (req: AuthRequest, res) => {
  try {
    const data: any = await refunds.requestRefund(actor(req), String(req.params.id), req.body);
    if (data?.status === 'Completed' && Array.isArray(data.refunds)) void notifyRefundRecorded(actor(req), data.refunds).catch(() => {});
    return res.json({ success: true, data });
  }
  catch (error: any) { return res.status(error.statusCode || 400).json({ success: false, message: error.message }); }
});
router.post('/refund-requests/:requestId/complete', async (req: AuthRequest, res) => {
  try {
    const data: any = await refunds.completeRefund(actor(req), Number(req.params.requestId), req.body);
    if (data?.refundId && data.reservationId) void notifyRefundRecorded(actor(req), [data]).catch(() => {});
    return res.json({ success: true, data });
  }
  catch (error: any) { return res.status(error.statusCode || 400).json({ success: false, message: error.message }); }
});
router.post('/refunds/:refundId/reverse', async (req: AuthRequest, res) => {
  try { return res.json({ success: true, data: await refunds.reverseRefund(actor(req), Number(req.params.refundId), req.body || {}) }); }
  catch (error: any) { return res.status(error.statusCode || 400).json({ success: false, message: error.message }); }
});
router.get('/approval-inbox/count', async (req: AuthRequest, res) => {
  try { return res.json({ success: true, data: await inbox.approvalCount(actor(req)) }); }
  catch (error: any) { return res.status(error.statusCode || 400).json({ success: false, message: error.message }); }
});
router.get('/approval-inbox', async (req: AuthRequest, res) => {
  try { return res.json({ success: true, data: await inbox.approvalInbox(actor(req), req.query) }); }
  catch (error: any) { return res.status(error.statusCode || 400).json({ success: false, message: error.message }); }
});
router.get('/approval-inbox/:requestId', async (req: AuthRequest, res) => {
  try { return res.json({ success: true, data: await inbox.approvalDetail(actor(req), Number(req.params.requestId)) }); }
  catch (error: any) { return res.status(error.statusCode || 400).json({ success: false, message: error.message }); }
});
router.get('/correction-access', async (req: AuthRequest, res) => {
  try { return res.json({ success: true, data: await approvals.correctionAccess(actor(req)) }); }
  catch (error: any) { return res.status(403).json({ success: false, message: error.message }); }
});
router.get('/correction-requests', async (req: AuthRequest, res) => {
  try { return res.json({ success: true, data: await approvals.listRequests(actor(req), typeof req.query.reservationId === 'string' ? req.query.reservationId : undefined) }); }
  catch (error: any) { return res.status(403).json({ success: false, message: error.message }); }
});
router.post('/correction-requests/:requestId/preview', async (req: AuthRequest, res) => {
  try { return res.json({ success: true, data: await approvals.previewRequest(actor(req), Number(req.params.requestId)) }); }
  catch (error: any) { return res.status(400).json({ success: false, message: error.message }); }
});
router.post('/correction-requests/:requestId/review', async (req: AuthRequest, res) => {
  try { return res.json({ success: true, data: await approvals.reviewRequest(actor(req), Number(req.params.requestId), req.body) }); }
  catch (error: any) { return res.status(400).json({ success: false, message: error.message }); }
});
// Approvals are no longer used: staff apply what they are allowed to directly, and manager-only
// actions are done by a manager. Requests already created can still be resolved (review route above).
router.post('/:id/correction-requests', (_req: AuthRequest, res) => res.status(403).json({
  success: false, message: 'Approval requests are no longer used. Ask a manager to make this change.',
}));

// Receipts: every print or reprint is recorded with the figures as printed (never changed later).
router.post('/:id/receipts', async (req: AuthRequest, res) => {
  try { return res.status(201).json({ success: true, data: await receipts.recordReceiptPrint(actor(req), String(req.params.id), req.body || {}) }); }
  catch (error: any) { return res.status(error.statusCode || 400).json({ success: false, message: error.message }); }
});
router.get('/:id/receipts', async (req: AuthRequest, res) => {
  try { return res.json({ success: true, data: await receipts.listReceiptPrints(actor(req), String(req.params.id)) }); }
  catch (error: any) { return res.status(error.statusCode || 400).json({ success: false, message: error.message }); }
});
router.get('/:id/corrections', async (req: AuthRequest, res) => {
  try { return res.json({ success: true, data: await recovery.correctionHistory(String(req.params.id), { userId: req.user!.userId, propertyId: req.user!.propertyId }) }); }
  catch (error: any) { return res.status(400).json({ success: false, message: error.message }); }
});
router.post('/:id/corrections', async (req: AuthRequest, res) => {
  try { return res.json({ success: true, data: await (req.body.preview === true ? recoveryPreview(req) : recovery.correctBooking(String(req.params.id), actor(req), req.body)) }); }
  catch (error: any) { return res.status(error.code === 'OVERPAYMENT' ? 409 : 400).json({ success: false, message: error.message, code: error.code, details: error.details }); }
});

async function recoveryPreview(req: AuthRequest) {
  const { prisma } = await import('../../shared/utils/prisma');
  return prisma.$transaction(tx => recovery.correctBookingInTransaction(tx, String(req.params.id), actor(req), { ...req.body, preview: true }, true), { isolationLevel: 'Serializable', timeout: 15000 });
}

// Extra charges (laundry, minibar...) and their linked reversals.
router.post('/:id/charges', async (req: AuthRequest, res) => {
  try { return res.status(201).json({ success: true, data: await charges.addCharge(actor(req), String(req.params.id), req.body || {}) }); }
  catch (error: any) { return res.status(error.statusCode || 400).json({ success: false, message: error.message }); }
});
router.post('/:id/charges/:chargeId/reverse', async (req: AuthRequest, res) => {
  try { return res.status(201).json({ success: true, data: await charges.reverseCharge(actor(req), String(req.params.id), req.params.chargeId, req.body || {}) }); }
  catch (error: any) { return res.status(error.statusCode || 400).json({ success: false, message: error.message }); }
});
// Guests sharing a booked room: quote, add (with the room type's extra-guest fee), remove.
router.get('/:id/rooms/:stayId/guests/quote', async (req: AuthRequest, res) => {
  try { return res.json({ success: true, data: await guests.guestQuote(actor(req), String(req.params.id), req.params.stayId) }); }
  catch (error: any) { return res.status(error.statusCode || 400).json({ success: false, message: error.message }); }
});
router.post('/:id/rooms/:stayId/guests', async (req: AuthRequest, res) => {
  try { return res.status(201).json({ success: true, data: await guests.addGuest(actor(req), String(req.params.id), req.params.stayId, req.body || {}) }); }
  catch (error: any) { return res.status(error.statusCode || 400).json({ success: false, message: error.message }); }
});
router.post('/:id/rooms/:stayId/guests/:guestId/remove', async (req: AuthRequest, res) => {
  try { return res.json({ success: true, data: await guests.removeGuest(actor(req), String(req.params.id), req.params.stayId, req.params.guestId, req.body || {}) }); }
  catch (error: any) { return res.status(error.statusCode || 400).json({ success: false, message: error.message }); }
});
// A guest who arrived after midnight or yesterday and was not typed in (one day back at most).
router.post('/late-entry', requirePermission('CanCheckInGuest'), async (req: AuthRequest, res) => {
  try { return res.status(201).json({ success: true, data: await lateEntry.enterLateStay(actor(req), req.body || {}) }); }
  catch (error: any) { return res.status(error.statusCode || 400).json({ success: false, message: error.message, code: error.code, details: error.details }); }
});
// Reservation routes
router.post('/', reservationController.createReservation);
router.get('/', reservationController.getReservations);
router.get('/view-counts', reservationController.getViewCounts);
router.get('/date-range', reservationController.getReservationsByDateRange);
router.get('/:id', reservationController.getReservationById);
router.get('/:id/stats', reservationController.getReservationStats);
router.put('/:id', reservationController.updateReservation);
router.delete('/:id', requirePermission('CanCancelReservation'), reservationController.cancelReservation);
router.post('/:id/refund', (_req, res) => res.status(400).json({ success: false, message: 'Use Refunds on the reservation to request approval and record money returned separately.' }));
router.post('/:id/check-in', requirePermission('CanCheckInGuest'), reservationController.checkInGuest);
router.post('/:id/check-out', requirePermission('CanCheckOutGuest'), reservationController.checkOutGuest);

// 🌟 Individual Reservation Room Status Update
router.patch('/rooms/:reservationRoomId/status', (req, res, next) => requirePermission(req.body.status === 'CheckedIn' ? 'CanCheckInGuest' : 'CanCheckOutGuest')(req, res, next), reservationController.updateReservationRoomStatus);
// Who may extend is decided by the correction policy (managers; receptionists at the agreed rate).
router.patch('/rooms/:reservationRoomId/extend', reservationController.extendReservationRoom);
// Early arrival (dates and check-in saved together) and its same-day undo. Same permission as check-in.
router.get('/rooms/:reservationRoomId/early-arrival', requirePermission('CanCheckInGuest'), reservationController.previewEarlyArrival);
router.post('/rooms/:reservationRoomId/early-arrival', requirePermission('CanCheckInGuest'), reservationController.confirmEarlyArrival);
router.get('/rooms/:reservationRoomId/early-arrival/undo', requirePermission('CanCheckInGuest'), reservationController.previewUndoEarlyArrival);
router.post('/rooms/:reservationRoomId/early-arrival/undo', requirePermission('CanCheckInGuest'), reservationController.undoEarlyArrival);
router.patch('/rooms/:reservationRoomId/occupant', requirePermission('CanCheckInGuest'), reservationController.updateOccupantName);
router.patch('/rooms/:reservationRoomId/presence', reservationController.updateGuestPresence);
export default router;
