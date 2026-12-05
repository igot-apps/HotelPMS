// Must load first: when ENABLE_TEST_CLOCK=true (never in production) it shifts the server's clock.
import { testClockEnabled } from './shared/utils/test-clock';
import express, { Express, Request, Response } from 'express';
import cors from 'cors';
import { finalErrorHandler, safeErrorResponses } from './shared/middleware/safe-errors';
import helmet from 'helmet';
import morgan from 'morgan';
import dotenv from 'dotenv';

console.log(`Using TypeScript version: ${require('typescript').version}\n`);

// Import modules
import authRoutes from './modules/auth/auth.routes';
import { platformAdminRoutes, platformAuthRoutes } from './modules/platform-admin/platform-admin.routes';
import { ensureDefaultAdmin } from './modules/platform-admin/platform-admin.service';
import propertyRoutes from './modules/property/property.routes';
import platformPropertyRoutes from './modules/property/platformProperty.routes';
import platformSubscriptionRoutes from './modules/payment/platform-subscription.routes';
import roomRoutes from './modules/room/room.routes';
import housekeepingRoutes from './modules/housekeeping/housekeeping.routes';
import roomIssueRoutes from './modules/housekeeping/room-issues.routes';
import notificationsRoutes from './modules/notifications/notifications.routes';
import phoneVerifyRoutes from './modules/notifications/phone-verify.routes';
import guestRoutes from './modules/guest/guest.routes';
import reservationRoutes from './modules/reservation/reservation.routes';
import paymentRoutes from './modules/payment/payment.routes';
import { payoutRoutes, platformPayoutRoutes } from './modules/payment/payout.routes';
import { refreshOpenWithdrawals } from './modules/payment/withdrawal.service';
import { moolreBaseUrl, moolreMode } from './modules/payment/moolre.client';
import reportRoutes from './modules/reports/report.routes';
import userRoutes from './modules/user/user.routes';
import dashboardRoutes from './modules/dashboard/dashboard.routes';
import amenityRoutes from './modules/amenity/amenity.routes';
import publicRoutes from './modules/public/public.routes';
import aiRoutes, { aiAdminRoutes } from './modules/ai/ai.routes';
import publicImagesRoutes from './modules/public/public-images.routes';
import publicAuthRoutes from './modules/public/public-auth.routes';
import testClockRoutes from './shared/test-clock.routes';
import pushRoutes from './modules/notifications/push.routes';
import { notifyOverstays } from './modules/notifications/push-events';
import { runHousekeepingAlerts } from './modules/notifications/housekeeping-alerts';
import { expireOnlineHolds } from './modules/reservation/online-hold.service';
import { expireUnarrivedStays } from './modules/reservation/recovery.service';
import { activateReadyWebsiteDomains } from './modules/property/domain-auto-activation.service';
import { loadPaymentMode } from './modules/payment/payment-mode.service';
import { sendSubscriptionReminders } from './modules/payment/subscription-reminder.service';

// Load environment variables
dotenv.config();

// Create Express app
const app: Express = express();

// Middleware
app.use(helmet());
// The browser may read the Date header: the app uses it as the trusted clock (device clocks can be wrong).
app.use(cors({ exposedHeaders: ['Date'] }));
// Test clock: the screens read the time from this header, so it must follow the shifted clock.
if (testClockEnabled) app.use((_req, res, next) => { res.setHeader('Date', new Date().toUTCString()); next(); });
// Replace internal error text (database, code) with a friendly message before it reaches users.
app.use(safeErrorResponses);

// ⚠️ CRITICAL: Moolre webhooks need the raw body for the signature check.
app.use('/api/payments/webhooks/moolre', express.raw({ type: 'application/json' }));

// Standard JSON parsing for everything else
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

// Logging
if (process.env.NODE_ENV === 'development') {
  app.use(morgan('dev'));
}

// request log
app.use((req, _res, next) => {
  console.log(`➡️ ${req.method} ${req.originalUrl}\n`);
  next();
});

// Health check
app.get('/health', (_req: Request, res: Response) => {
  res.status(200).json({
    status: 'OK',
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV,
  });
});

// Root endpoint
app.get('/', (_req: Request, res: Response) => {
  res.json({
    message: 'Hotel PMS API',
    version: '1.0.0',
    docs: '/api/docs',
  });
});




// API Routes
app.use('/api/auth/platform', platformAuthRoutes); // Super Admin sign-in and recovery (separate rate limits)
app.use('/api/auth', authRoutes);
app.use('/api/properties', propertyRoutes);
app.use('/api/platform/properties', platformPropertyRoutes);
app.use('/api/platform/subscription-settings', platformSubscriptionRoutes);
app.use('/api/platform/admins', platformAdminRoutes);
app.use('/api/rooms', roomRoutes);
app.use('/api/housekeeping', housekeepingRoutes);
app.use('/api/room-issues', roomIssueRoutes);
app.use('/api/phone-verification', phoneVerifyRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/push', pushRoutes);
app.use('/api/guests', guestRoutes);
app.use('/api/reservations', reservationRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/payouts', payoutRoutes);
app.use('/api/platform/payouts', platformPayoutRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/users', userRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/amenities', amenityRoutes);
app.use('/api/public/images', publicImagesRoutes);
app.use('/api/public/auth', publicAuthRoutes); // 🌟 Mount Public Auth Routes
app.use('/api/test-clock', testClockRoutes); // reports enabled:false unless ENABLE_TEST_CLOCK=true
app.use('/api/public', publicRoutes); // 🌟 Mount Public Routes
app.use('/api/ai', aiRoutes);
app.use('/api/platform/ai', aiAdminRoutes);

// 404 handler
app.use((_req: Request, res: Response) => {
  res.status(404).json({
    success: false,
    message: 'Route not found',
  });
});

// Error handling middleware: logs details, never sends internal text to users.
app.use(finalErrorHandler);

// Start server
const PORT = process.env.PORT || 3000;
if (require.main === module) {
  // Keep failures in background tasks visible in the logs; restart cleanly on a real crash.
  process.on('unhandledRejection', reason => console.error('[unhandled rejection]', reason));
  process.on('uncaughtException', error => { console.error('[uncaught exception]', error); process.exit(1); });
  // Request-time checks also release holds when a sleeping Render service wakes up.
  const releaseHolds = () => expireOnlineHolds().catch(() => console.error('Could not release expired online booking holds; will retry.'));
  void releaseHolds();
  setInterval(releaseHolds, 30000).unref();
  // Rooms whose guest never arrived expire on their departure date, even when nobody is signed in.
  const expireStays = () => expireUnarrivedStays().catch(error => console.error('Could not expire unarrived reservations; will retry.', error));
  void expireStays();
  setInterval(expireStays, 5 * 60 * 1000).unref();
  // Push notifications for guests past checkout (no-op unless VAPID keys are set).
  const checkOverstays = () => notifyOverstays().catch(() => console.warn('Could not check overstays for notifications.'));
  setInterval(checkOverstays, 5 * 60 * 1000).unref();
  // Housekeepers: urgent rooms (guest arriving today) and the morning checkout/check-in summary.
  const checkHousekeeping = () => runHousekeepingAlerts().catch(() => console.warn('Could not check housekeeping notifications.'));
  setInterval(checkHousekeeping, 5 * 60 * 1000).unref();
  // Withdrawals without a final answer are checked with Moolre until they have one.
  const checkWithdrawals = () => refreshOpenWithdrawals().catch(() => console.warn('Could not check open withdrawals.'));
  setInterval(checkWithdrawals, 60 * 1000).unref();
  const remindManagers = () => sendSubscriptionReminders().catch(() => console.warn('Could not check subscription reminders.'));
  void remindManagers();
  setInterval(remindManagers, 30 * 60 * 1000).unref();
  void activateReadyWebsiteDomains().catch(error => console.error('Could not check automatic domain activation:', error));
  setInterval(() => {
    void activateReadyWebsiteDomains().catch(error => console.error('Could not check automatic domain activation:', error));
  }, 5 * 60 * 1000).unref();
  // The default Super Admin (PLATFORM_DEFAULT_ADMIN_EMAIL) always exists, so its password can be reset by email.
  void ensureDefaultAdmin().catch(error => console.error('Could not ensure the default platform administrator:', error instanceof Error ? error.message : error));
  // The payment mode must be known before any request: without it the server does not start.
  const start = async () => {
    for (let tries = 1; ; tries++) {
      try { await loadPaymentMode(); break; }
      catch (error) { if (tries >= 5) throw error; await new Promise(resolve => setTimeout(resolve, 3000)); }
    }
    console.log(`💳 Moolre payments: ${moolreMode().toUpperCase()} (${moolreBaseUrl()})`);
    setInterval(() => loadPaymentMode().catch(() => console.warn('Could not reload the payment mode.')), 15000).unref();
    app.listen(PORT, () => {
    console.log(`🚀 Server running on http://localhost:${PORT}\n`);
    console.log(`📊 Environment: ${process.env.NODE_ENV}\n`);
    });
  };
  start().catch(error => { console.error('Could not start the server:', error); process.exit(1); });
}

export default app;
