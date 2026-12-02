import { randomUUID } from 'node:crypto';
import { prisma } from '../../shared/utils/prisma';
import { checkPaymentStatus, liveAllowedHere, moolreMode, platformMoolreConfig, setMoolreModeOverride } from './moolre.client';
import { requirePassword } from './withdrawal.service';

const failure = (message: string, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const IN_PROGRESS_MS = 15 * 60 * 1000;

/** Reads the Super Admin's choice. Run before the server accepts requests, then regularly. */
export async function loadPaymentMode() {
  const settings = await prisma.payoutSettings.findUnique({ where: { id: 1 }, select: { paymentMode: true } });
  setMoolreModeOverride(settings?.paymentMode);
}

/** Real payments started in the last minutes: their result must be known before test mode. */
async function paymentsInProgress() {
  const createdAt = { gt: new Date(Date.now() - IN_PROGRESS_MS) };
  const [guests, hotels] = await Promise.all([
    prisma.guestPaymentAttempt.count({ where: { updatedAt: createdAt, status: { in: ['Initializing', 'OtpRequired', 'Verifying', 'Pending', 'Unknown'] } } }),
    prisma.subscriptionPayment.count({ where: { createdAt, status: { in: ['Pending', 'Processing'] } } }),
  ]);
  return guests + hotels;
}

export async function getPaymentMode() {
  return { mode: moolreMode(), liveAllowedHere: liveAllowedHere() };
}

export async function setPaymentMode(adminId: number, input: any) {
  const mode = input?.mode;
  if (mode !== 'live' && mode !== 'sandbox') throw failure('Choose live or test mode.');
  if (input?.confirm !== (mode === 'live' ? 'LIVE' : 'TEST')) throw failure(`Type ${mode === 'live' ? 'LIVE' : 'TEST'} to confirm.`);
  const admin = await prisma.user.findUniqueOrThrow({ where: { userId: adminId }, select: { passwordHash: true } });
  await requirePassword(adminId, admin.passwordHash, input?.password);
  await loadPaymentMode();
  const before = moolreMode();
  if (before === mode) return getPaymentMode();

  if (mode === 'live') {
    if (!liveAllowedHere()) throw failure('Live mode is only available on the online server.', 409);
    const platform = platformMoolreConfig();
    if (!platform) throw failure('The platform Moolre keys are not set on the server.', 409);
    // A read-only question about a reference that does not exist: proves live Moolre accepts the keys.
    const check = await checkPaymentStatus(platform, `MODE-CHECK-${randomUUID()}`, 'live').catch(() => null);
    if (check?.status !== 'not_found') throw failure('Live Moolre did not accept the keys on the server, so nothing was changed. Check them with Moolre.', 409);
  } else if (await paymentsInProgress()) {
    throw failure('A real payment is in progress. Try again in 15 minutes, so it is not missed.', 409);
  }

  // Going live never opens real withdrawals by itself: that stays a separate step.
  const closing = mode === 'live' ? { liveEnabled: false } : {};
  await prisma.$transaction(async tx => {
    await tx.payoutSettings.upsert({ where: { id: 1 }, create: { id: 1, paymentMode: mode, updatedBy: adminId }, update: { paymentMode: mode, ...closing, updatedBy: adminId } });
    await tx.auditLog.create({ data: { userId: adminId, entityType: 'PayoutSettings', action: mode === 'live' ? 'PaymentModeLive' : 'PaymentModeTest', oldData: { mode: before }, newData: { mode } } });
  });
  setMoolreModeOverride(mode);
  return getPaymentMode();
}
