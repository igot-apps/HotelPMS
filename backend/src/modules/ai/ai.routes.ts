import { Router, Request, Response } from 'express';
import { authenticate, AuthRequest, requirePlatformAdmin } from '../../shared/middleware/auth.middleware';
import { accessReport, chat, saveSettings, settings, usageReport } from './ai.service';
import { defaultHotelHostname, isCentralWebsiteHost, resolveWebsiteHostname } from '../property/website-domain.service';
import { requireBookingGuest } from '../public/public.routes';
import { hotelAiAccess } from '../payment/subscription-access';
import { prisma } from '../../shared/utils/prisma';
import { checkGuestPaymentStatus } from '../payment/guest-payment-attempt.service';
import { askManager, managerStatus } from './manager-ai.service';

const router = Router();
const errorResponse = (res: Response, error: any) => res.status(error.statusCode || 503).json({ success: false, message: error.message || 'Assistant unavailable.' });
const reservationIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * The chat itself never requires sign-in. When a guest token is sent, it is checked with the
 * same requireBookingGuest rules the booking endpoints use; an invalid or out-of-scope token
 * simply means "not signed in". The model only ever learns yes/no, never who the guest is.
 * This is guidance only: the reservation and payment endpoints validate the token themselves.
 */
export async function signedInGuest(req: any, propertyId: number): Promise<{ guestId: number } | null> {
  if (typeof req.headers?.authorization !== 'string' || !req.headers.authorization.startsWith('Bearer ')) return null;
  let passed = false;
  const ignore: any = { status: () => ignore, json: () => ignore };
  try { await requireBookingGuest(req, ignore, () => { passed = true; }); } catch { return null; }
  if (!passed || !req.bookingGuest || (req.guestPropertyId && req.guestPropertyId !== propertyId)) return null;
  return { guestId: req.bookingGuest.guestId };
}

// Turns the existing, verified payment status into a coarse stage the model may hear about.
// No amounts, names, phones or codes go to the model.
export function bookingStage(status: { status: string; providerStatus?: string }) {
  switch (status.status) {
    case 'paid': return 'payment_confirmed';
    case 'pending': case 'otp_required': case 'unknown': return 'payment_in_progress';
    case 'released': return 'expired_room_released';
    default: return status.providerStatus === 'failed' ? 'payment_failed_can_retry' : 'awaiting_payment';
  }
}

router.get('/status', async (req: Request, res: Response) => {
  try {
    const config = await settings();
    const enabled = Boolean(config && process.env.OPENROUTER_API_KEY?.trim() && Number(config.monthlyLimitUsd) >= 0.1);
    const origin = req.get('origin') || req.get('referer');
    const host = origin ? new URL(origin).hostname : '';
    const code = String(req.query.propertyCode || '');
    let hotel = false;
    let hotelName: string | null = null;
    if (enabled && config?.hotelEnabled && Number(config.hotelLimitUsd) >= 0.1) {
      const resolvedHost = isCentralWebsiteHost(host) && /^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(code) ? defaultHotelHostname(code) : host;
      const site = resolvedHost ? await resolveWebsiteHostname(resolvedHost) : null;
      const access = site ? await hotelAiAccess(site.propertyId) : null;
      hotel = Boolean(access?.allowed && (access.limitUsd ?? Number(config.propertyLimitUsd)) >= 0.1);
      if (hotel) hotelName = site!.propertyName;
    }
    return res.json({ success: true, data: { sales: enabled && Boolean(config?.salesEnabled) && Number(config.salesLimitUsd) >= 0.1 && isCentralWebsiteHost(host), hotel, hotelName } });
  } catch { return res.json({ success: true, data: { sales: false, hotel: false } }); }
});

router.post('/sales', async (req: Request, res: Response) => {
  try {
    const origin = req.get('origin');
    if (origin && !isCentralWebsiteHost(new URL(origin).hostname)) return res.status(403).json({ success: false, message: 'This assistant is for HideOut24.' });
    return res.json({ success: true, data: await chat({ kind: 'sales', message: req.body?.message, history: req.body?.history, visitor: req.ip || 'unknown' }) });
  } catch (error) { return errorResponse(res, error); }
});

router.post('/hotel', async (req: Request, res: Response) => {
  try {
    const origin = req.get('origin');
    if (!origin) return res.status(403).json({ success: false, message: 'Hotel website required.' });
    const host = new URL(origin).hostname;
    const central = isCentralWebsiteHost(host);
    const requestedCode = typeof req.body?.propertyCode === 'string' ? req.body.propertyCode : '';
    const hotelHost = central && /^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(requestedCode) ? defaultHotelHostname(requestedCode) : host;
    const site = hotelHost ? await resolveWebsiteHostname(hotelHost) : null;
    if (!site) return res.status(404).json({ success: false, message: 'Hotel website unavailable.' });
    if (central && site.propertyCode.toLowerCase() !== requestedCode.toLowerCase()) return res.status(404).json({ success: false, message: 'Hotel website unavailable.' });
    const guest = await signedInGuest(req, site.propertyId);
    // A booking the chat prepared earlier: its status comes from the existing payment-status
    // service (ownership and hotel checked there), never from the browser.
    let booking: Awaited<ReturnType<typeof checkGuestPaymentStatus>> | null = null;
    const reservationId = req.body?.reservationId;
    if (guest && typeof reservationId === 'string' && reservationIdPattern.test(reservationId)) {
      try { booking = await checkGuestPaymentStatus(site.propertyCode, reservationId, guest.guestId); } catch { booking = null; }
    }
    const data = await chat({ kind: 'hotel', hostname: hotelHost!, message: req.body?.message, history: req.body?.history, checkIn: req.body?.checkIn, checkOut: req.body?.checkOut,
      visitor: `${site.propertyId}:${req.ip || 'unknown'}`, signedIn: Boolean(guest), bookingStage: booking ? bookingStage(booking) : null });
    return res.json({ success: true, data: { ...data, signedIn: Boolean(guest), booking: booking && {
      reservationId: booking.reservationId, status: booking.status, bookingStatus: booking.bookingStatus, confirmationCode: booking.confirmationCode,
      amountPaid: booking.amountPaid, balanceDue: booking.balanceDue, providerStatus: booking.providerStatus, message: booking.message,
    } } });
  } catch (error) { return errorResponse(res, error); }
});

router.get('/hotel/reservations', requireBookingGuest, async (req: any, res: Response) => {
  try {
    const origin = req.get('origin') || req.get('referer');
    if (!origin) return res.status(403).json({ success: false, message: 'Hotel website required.' });
    const host = new URL(origin).hostname;
    const code = String(req.query.propertyCode || '');
    const hotelHost = isCentralWebsiteHost(host) && /^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(code) ? defaultHotelHostname(code) : host;
    const site = hotelHost ? await resolveWebsiteHostname(hotelHost) : null;
    if (!site || (isCentralWebsiteHost(host) && site.propertyCode.toLowerCase() !== code.toLowerCase()) || (req.guestPropertyId && req.guestPropertyId !== site.propertyId)) return res.status(404).json({ success: false, message: 'Hotel website unavailable.' });
    const records = await prisma.reservation.findMany({ where: { propertyId: site.propertyId, platformGuestId: req.bookingGuest.guestId, source: 'Website' }, select: {
      reservationId: true, confirmationCode: true, status: true, checkInDate: true, checkOutDate: true, totalAmount: true, amountPaid: true,
      reservationRooms: { select: { roomTypeNameSnapshot: true } },
    }, orderBy: { createdAt: 'desc' }, take: 5 });
    return res.json({ success: true, data: records.map(r => ({ ...r, totalAmount: Number(r.totalAmount), amountPaid: Number(r.amountPaid),
      balanceDue: Math.max(0, Math.round((Number(r.totalAmount) - Number(r.amountPaid)) * 100) / 100) })) });
  } catch (error) { return errorResponse(res, error); }
});

// Manager assistant (staff app): managers only, for the hotel in their session. Read-only.
router.get('/manager/status', authenticate, async (req: AuthRequest, res: Response) => {
  try { return res.json({ success: true, data: await managerStatus(req.user!.userId, req.user!.propertyId) }); }
  catch { return res.json({ success: true, data: { available: false, reason: 'error' } }); }
});
router.post('/manager', authenticate, async (req: AuthRequest, res: Response) => {
  try { return res.json({ success: true, data: await askManager({ userId: req.user!.userId, propertyId: req.user!.propertyId, message: req.body?.message, history: req.body?.history }) }); }
  catch (error: any) {
    // Unexpected errors never reach the browser with internal details.
    if (!error?.statusCode) console.error('[ai] manager assistant failed:', error?.message);
    return errorResponse(res, error?.statusCode ? error : { statusCode: 503, message: 'The assistant is temporarily unavailable. Please try again.' });
  }
});

export const aiAdminRoutes = Router();
aiAdminRoutes.use(authenticate, requirePlatformAdmin);
type ModelCatalog = { at: number; models: Array<{ id: string; name: string; inputUsdPerMillion: number; outputUsdPerMillion: number }> };
let modelCatalog: ModelCatalog | null = null;
let catalogRequest: Promise<ModelCatalog> | null = null;
async function openRouterModels() {
  if (modelCatalog && Date.now() - modelCatalog.at < 30 * 60_000) return modelCatalog.models;
  if (!catalogRequest) catalogRequest = (async () => {
    const response = await fetch('https://openrouter.ai/api/v1/models?input_modalities=text&output_modalities=text&sort=pricing-low-to-high', { signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error('OpenRouter model catalog unavailable.');
    const payload: any = await response.json();
    const models = (Array.isArray(payload.data) ? payload.data : []).filter((item: any) =>
      typeof item?.id === 'string' && /^[a-z0-9._-]+\/[a-z0-9._:-]+$/i.test(item.id)
      && item.id.length <= 120 && item.architecture?.input_modalities?.includes('text')
      && item.architecture?.output_modalities?.includes('text'))
      .map((item: any) => ({ id: item.id, name: String(item.name || item.id).slice(0, 120),
        inputUsdPerMillion: Number(item.pricing?.prompt || 0) * 1_000_000,
        outputUsdPerMillion: Number(item.pricing?.completion || 0) * 1_000_000 }))
      .filter((item: any) => Number.isFinite(item.inputUsdPerMillion) && Number.isFinite(item.outputUsdPerMillion));
    return { at: Date.now(), models };
  })();
  try { modelCatalog = await catalogRequest; return modelCatalog!.models; }
  catch { if (modelCatalog) return modelCatalog.models; throw new Error('Could not load OpenRouter models. Try again shortly.'); }
  finally { catalogRequest = null; }
}
aiAdminRoutes.get('/models', async (_req: AuthRequest, res: Response) => {
  try { return res.json({ success: true, data: await openRouterModels() }); }
  catch { return res.status(503).json({ success: false, message: 'Could not load OpenRouter models. Try again shortly.' }); }
});
aiAdminRoutes.get('/settings', async (_req: AuthRequest, res: Response) => {
  try { return res.json({ success: true, data: { settings: await settings(), keyConfigured: Boolean(process.env.OPENROUTER_API_KEY?.trim()) } }); }
  catch (error) { return errorResponse(res, error); }
});
aiAdminRoutes.put('/settings', async (req: AuthRequest, res: Response) => {
  try { return res.json({ success: true, data: await saveSettings(req.body, req.user!.userId) }); }
  catch (error) { return errorResponse(res, error); }
});
aiAdminRoutes.get('/access', async (req: AuthRequest, res: Response) => {
  try { return res.json({ success: true, data: await accessReport(String(req.query.search || '').trim().slice(0, 100)) }); }
  catch (error) { return errorResponse(res, error); }
});
aiAdminRoutes.get('/usage', async (_req: AuthRequest, res: Response) => {
  try { return res.json({ success: true, data: await usageReport() }); }
  catch (error) { return errorResponse(res, error); }
});
export default router;
