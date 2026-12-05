import { createHash, randomUUID } from 'node:crypto';
import { prisma } from '../../shared/utils/prisma';
import { comparePassword } from '../../shared/utils/password';
import { atProperty } from '../../shared/utils/property-access';
import { notifyStaffLater } from '../notifications/push.service';
import { normalizeChannel, normalizePayer, platformMoolreConfig } from './moolre.client';
import { moolreConfigFor } from './guest-payment.service';
import { walletBalance } from './hotel-wallet.service';
import { checkPayout, lookupHolder, moolreBalance, payoutConfig, payoutFeePercent, payoutMode, payoutsAllowed, PayoutMode, sendPayout } from './moolre-payout.client';

const failure = (message: string, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const round2 = (n: number) => Math.round(n * 100) / 100;
const CHANGE_WAIT_MS = 24 * 60 * 60 * 1000;
const MIN_WITHDRAWAL = 1;
const WALLET_LOCK = 884201; // advisory lock namespace: one balance change per hotel at a time

const lockWallet = (tx: any, propertyId: number) => tx.$executeRaw`SELECT pg_advisory_xact_lock(${WALLET_LOCK}::int, ${propertyId}::int)`;
const maskNumber = (n: string) => `${n.slice(0, 3)}****${n.slice(-3)}`;
const twoDecimals = (n: number) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6;

async function requireManager(userId: number, propertyId: number) {
  const user = await prisma.user.findFirst({ where: { userId, isActive: true, ...atProperty(propertyId) }, select: { passwordHash: true, role: { select: { roleName: true } } } });
  if (!user || user.role.roleName !== 'Manager') throw failure('Only the hotel manager can use withdrawals.', 403);
  return user;
}

const attempts = new Map<number, { count: number; until: number }>();
export async function requirePassword(userId: number, passwordHash: string, password: unknown) {
  const now = Date.now();
  const current = attempts.get(userId);
  const entry = current && current.until > now ? current : { count: 0, until: now + 10 * 60 * 1000 };
  if (entry.count >= 5) throw failure('Too many wrong passwords. Try again in a few minutes.', 429);
  entry.count += 1; // counted before the check so parallel guesses cannot slip through
  attempts.set(userId, entry);
  if (typeof password !== 'string' || !password || !(await comparePassword(password, passwordHash))) throw failure('Your password is not correct.', 403);
  attempts.delete(userId);
}

async function payoutSwitches(db: any = prisma) {
  const settings = await db.payoutSettings.findUnique({ where: { id: 1 } });
  const liveEnabled: boolean = settings?.liveEnabled ?? false;
  return { paused: (settings?.paused ?? true) as boolean, liveEnabled, allowed: payoutsAllowed(liveEnabled) };
}

async function usesPlatformWallet(propertyId: number) {
  const property = await prisma.property.findUniqueOrThrow({ where: { propertyId }, select: { moolreUsername: true, moolrePublicKey: true, moolreAccountNumber: true, moolreWebhookSecret: true } });
  const config = moolreConfigFor(property);
  const platform = platformMoolreConfig();
  return Boolean(config && platform && config.account === platform.account);
}

const ENTRY_PAGE_SIZE = 10;

export async function getWallet(userId: number, propertyId: number, entryPage = 1) {
  await requireManager(userId, propertyId);
  const mode = payoutMode();
  const page = Math.max(1, Math.floor(Number(entryPage)) || 1);
  const [balance, account, entries, entriesTotal, withdrawals, switches, platformWallet] = await Promise.all([
    walletBalance(prisma, propertyId, mode),
    prisma.hotelPayoutAccount.findUnique({ where: { propertyId } }),
    prisma.hotelWalletEntry.findMany({ where: { propertyId, mode }, orderBy: { entryId: 'desc' }, skip: (page - 1) * ENTRY_PAGE_SIZE, take: ENTRY_PAGE_SIZE }),
    prisma.hotelWalletEntry.count({ where: { propertyId, mode } }),
    prisma.hotelWithdrawal.findMany({ where: { propertyId, mode }, orderBy: { withdrawalId: 'desc' }, take: 50 }),
    payoutSwitches(),
    usesPlatformWallet(propertyId),
  ]);
  const people = await prisma.user.findMany({ where: { userId: { in: [...new Set(withdrawals.map(w => w.requestedBy))] } }, select: { userId: true, fullName: true } });
  const nameOf = new Map(people.map(p => [p.userId, p.fullName]));
  return {
    mode, balance, paused: switches.paused, available: switches.allowed, platformWallet, feePercent: payoutFeePercent(), minimum: MIN_WITHDRAWAL,
    account: account && { channel: account.channel, receiver: maskNumber(account.receiver), holderName: account.holderName, usableFrom: account.usableFrom, usable: account.usableFrom <= new Date() },
    entries: entries.map(e => ({ entryId: e.entryId, type: e.type, amount: Number(e.amount), note: e.note, createdAt: e.createdAt })),
    entryPage: page, entryPageSize: ENTRY_PAGE_SIZE, entriesTotal, entryPages: Math.max(1, Math.ceil(entriesTotal / ENTRY_PAGE_SIZE)),
    withdrawals: withdrawals.map(w => ({
      withdrawalId: w.withdrawalId, amount: Number(w.amount), fee: Number(w.feeCharged ?? w.feeReserved), channel: w.channel, receiver: maskNumber(w.receiver),
      holderName: w.holderName, status: w.status, requestedBy: nameOf.get(w.requestedBy) || 'Former staff', createdAt: w.createdAt, completedAt: w.completedAt, reference: w.reference,
    })),
  };
}

function parseNumber(input: any) {
  const receiver = normalizePayer(input?.phone);
  const channel = normalizeChannel(input?.network);
  if (!receiver) throw failure('Enter a valid 10-digit mobile money number, e.g. 0241234567.');
  if (!channel) throw failure('Choose the mobile money network: MTN, Telecel or AT.');
  return { receiver, channel };
}
function requireConfig() {
  const config = payoutConfig();
  if (!config) throw failure('Withdrawals are not set up yet. Contact HideOut24 support.', 503);
  return config;
}
async function registeredName(channel: string, receiver: string) {
  const holderName = await lookupHolder(requireConfig(), channel, receiver);
  if (!holderName) throw failure('No mobile money account was found for this number and network.');
  return holderName;
}

/** Shows the registered name so the manager can confirm it before saving. */
export async function checkPayoutNumber(userId: number, propertyId: number, input: any) {
  await requireManager(userId, propertyId);
  const { receiver, channel } = parseNumber(input);
  return { holderName: await registeredName(channel, receiver) };
}

export async function savePayoutAccount(userId: number, propertyId: number, input: any) {
  const user = await requireManager(userId, propertyId);
  await requirePassword(userId, user.passwordHash, input?.password);
  const { receiver, channel } = parseNumber(input);
  const holderName = await registeredName(channel, receiver);
  if (input?.holderName !== holderName) throw failure('The name on this number changed. Check the number again.', 409);
  const changed = await prisma.$transaction(async tx => {
    await lockWallet(tx, propertyId);
    const old = await tx.hotelPayoutAccount.findUnique({ where: { propertyId } });
    if (old && old.receiver === receiver && old.channel === channel) return false;
    // A changed number waits, so someone who gets into the account cannot empty the wallet at once.
    const usableFrom = old ? new Date(Date.now() + CHANGE_WAIT_MS) : new Date();
    const data = { receiver, channel, holderName, usableFrom, updatedBy: userId };
    await tx.hotelPayoutAccount.upsert({ where: { propertyId }, create: { propertyId, ...data }, update: data });
    await tx.auditLog.create({ data: {
      userId, propertyId, entityType: 'PayoutAccount', action: 'PayoutAccountChanged',
      ...(old ? { oldData: { receiver: old.receiver, channel: old.channel, holderName: old.holderName } } : {}),
      newData: { receiver, channel, holderName, note: `${holderName} · ${channel} ${maskNumber(receiver)}` },
    } });
    return true;
  });
  if (changed) notifyStaffLater(propertyId, ['Manager'], { title: 'Withdrawal number changed', body: `Withdrawals now go to ${holderName} (${channel} ${maskNumber(receiver)}). If this was not you, contact HideOut24 at once.`, url: '/wallet', tag: `payout-account-${propertyId}` });
  return getWallet(userId, propertyId);
}

/** The same save always gives the same reference, so a retried request can never pay twice. */
const referenceFor = (userId: number, propertyId: number, key?: string) =>
  `WD-${propertyId}-${key ? createHash('sha256').update(`${userId}:${propertyId}:${key}`).digest('hex').slice(0, 32) : randomUUID()}`;

export async function requestWithdrawal(userId: number, propertyId: number, input: any, requestKey?: string) {
  const user = await requireManager(userId, propertyId);
  const amount = Number(input?.amount);
  if (!Number.isFinite(amount) || amount < MIN_WITHDRAWAL || amount > 99_999_999 || !twoDecimals(amount)) throw failure(`Enter an amount of at least GHS ${MIN_WITHDRAWAL}, with no more than 2 decimals.`);
  if (!(await payoutSwitches()).allowed) throw failure('Withdrawals are not switched on yet. Contact HideOut24 support.', 503);
  await requirePassword(userId, user.passwordHash, input?.password);
  const config = requireConfig();
  const mode = payoutMode();
  const fee = Math.ceil(amount * payoutFeePercent() - 1e-9) / 100;
  const reference = referenceFor(userId, propertyId, requestKey);

  // The money is taken from the balance and committed BEFORE Moolre is contacted.
  let withdrawal;
  try {
    withdrawal = await prisma.$transaction(async tx => {
      await lockWallet(tx, propertyId);
      const switches = await payoutSwitches(tx);
      if (switches.paused || !switches.allowed || payoutMode() !== mode) throw failure('Withdrawals are paused for now. Your balance is safe.', 503);
      const account = await tx.hotelPayoutAccount.findUnique({ where: { propertyId } });
      if (!account) throw failure('Add your mobile money number first.');
      if (mode === 'live' && /^SANDBOX/i.test(account.holderName)) throw failure('Your saved number is a test number. Change it to your own mobile money number.');
      if (account.usableFrom > new Date()) throw failure('Your new withdrawal number can be used 24 hours after it was changed.');
      if (await tx.hotelWithdrawal.findFirst({ where: { propertyId, mode, status: 'Pending' } })) throw failure('Another withdrawal is still being processed. Wait for it to finish.', 409);
      const balance = await walletBalance(tx, propertyId, mode);
      const needed = round2(amount + fee);
      if (needed > balance) throw failure(`Your balance is GHS ${balance.toFixed(2)}. This withdrawal needs GHS ${needed.toFixed(2)} including the transfer fee.`);
      const created = await tx.hotelWithdrawal.create({ data: { propertyId, mode, reference, amount, feeReserved: fee, channel: account.channel, receiver: account.receiver, holderName: account.holderName, activeKey: `${mode}:${propertyId}`, requestedBy: userId } });
      await tx.hotelWalletEntry.create({ data: { propertyId, mode, type: 'Withdrawal', amount: -amount, reference, createdBy: userId } });
      if (fee > 0) await tx.hotelWalletEntry.create({ data: { propertyId, mode, type: 'WithdrawalFee', amount: -fee, reference, createdBy: userId } });
      await tx.auditLog.create({ data: { userId, propertyId, entityType: 'Withdrawal', entityId: created.withdrawalId, action: 'WithdrawalRequested', newData: { amount, fee, reference, note: `To ${account.holderName} · ${account.channel} ${maskNumber(account.receiver)}` } } });
      return created;
    });
  } catch (error: any) {
    if (error?.code === 'P2002') throw failure('This withdrawal was already received. Check its status before trying again.', 409);
    throw error;
  }

  const result = await sendPayout(config, { channel: withdrawal.channel, receiver: withdrawal.receiver, amount, reference, mode });
  await recordSend(reference, result, true);
  // Moolre answers a failed send with txstatus 3; its status API then gives the final result straight away.
  if (result.outcome === 'pending' && result.code !== 'NETWORK') await refreshWithdrawal(reference).catch(() => {});
  const { status } = await prisma.hotelWithdrawal.findUniqueOrThrow({ where: { reference }, select: { status: true } });
  return { status, message: status === 'Paid' ? 'Your money has been sent.'
    : status === 'Failed' ? 'The withdrawal did not go through. The money is back in your balance.'
    : 'Your withdrawal is being processed. Do not send it again; it will update here.' };
}

async function recordSend(reference: string, result: Awaited<ReturnType<typeof sendPayout>>, firstSend: boolean, actorId?: number) {
  if (result.outcome === 'paid') return settle(reference, 'Paid', result, actorId);
  // A refusal of a resend says nothing about the first send, so it stays pending.
  if (result.outcome === 'failed' || (result.outcome === 'refused' && firstSend)) return settle(reference, 'Failed', result, actorId);
  await prisma.hotelWithdrawal.updateMany({ where: { reference, status: 'Pending' }, data: { providerCode: result.code } });
}

type Final = { code: string; transactionId?: string | null; fee?: number | null };

/** Applies Moolre's final answer exactly once. The ledger always matches the withdrawal's status. */
async function settle(reference: string, answer: 'Paid' | 'Failed', info: Final, actorId?: number) {
  const outcome = await prisma.$transaction(async tx => {
    const found = await tx.hotelWithdrawal.findUniqueOrThrow({ where: { reference } });
    await lockWallet(tx, found.propertyId);
    const w = await tx.hotelWithdrawal.findUniqueOrThrow({ where: { reference } });
    const { propertyId, mode } = w;
    const amount = Number(w.amount);
    const feeTaken = Number(w.feeCharged ?? w.feeReserved);
    const returned = w.status === 'Failed' || w.status === 'Reversed';
    if ((answer === 'Paid' && w.status === 'Paid') || (answer === 'Failed' && returned)) return null;
    const entry = (type: string, value: number, note: string) => tx.hotelWalletEntry.create({ data: { propertyId, mode, type, amount: value, reference, note } });
    const common = { activeKey: null, providerCode: info.code, providerTxId: info.transactionId ?? w.providerTxId, completedAt: new Date() };
    let status: 'Paid' | 'Failed' | 'Reversed';
    if (answer === 'Paid') {
      status = 'Paid';
      // Moolre paid after first reporting a failure: take the money out again so it is never paid twice.
      if (returned) await entry('WithdrawalRestored', -round2(amount + feeTaken), 'Moolre confirmed this withdrawal after first reporting it as failed.');
      const charged = info.fee ?? feeTaken;
      const difference = round2(feeTaken - charged);
      if (difference !== 0) await entry('FeeCorrection', difference, 'Actual transfer fee');
      await tx.hotelWithdrawal.update({ where: { reference }, data: { ...common, status, feeCharged: charged } });
    } else {
      status = w.status === 'Paid' ? 'Reversed' : 'Failed';
      await entry('WithdrawalReturned', round2(amount + feeTaken), status === 'Reversed' ? 'Reversed by the mobile money network' : 'Withdrawal failed');
      await tx.hotelWithdrawal.update({ where: { reference }, data: { ...common, status } });
    }
    await tx.auditLog.create({ data: { userId: actorId ?? w.requestedBy, propertyId, entityType: 'Withdrawal', entityId: w.withdrawalId, action: `Withdrawal${status}`, oldData: { status: w.status }, newData: { amount, reference, note: `Confirmed by Moolre (${info.code})` } } });
    return { propertyId, status, amount };
  });
  if (outcome) notifyStaffLater(outcome.propertyId, ['Manager'], { title: `Withdrawal ${outcome.status.toLowerCase()}`, body: outcome.status === 'Paid' ? `GHS ${outcome.amount.toFixed(2)} was sent to your mobile money number.` : `GHS ${outcome.amount.toFixed(2)} is back in your balance.`, url: '/wallet', tag: `withdrawal-${reference}` });
}

/** Asks Moolre for the truth about one withdrawal. Used by the webhook, the timer and the admin. */
export async function refreshWithdrawal(rawReference: string, actorId?: number): Promise<boolean> {
  const w = await prisma.hotelWithdrawal.findFirst({ where: { reference: { equals: rawReference, mode: 'insensitive' } } });
  if (!w) return false;
  // Asked at the Moolre it was sent to, even after the mode was switched.
  const status = await checkPayout(requireConfig(), w.reference, w.mode as PayoutMode);
  if (status.status === 'paid') {
    if (status.amount !== null && Math.round(status.amount * 100) !== Math.round(Number(w.amount) * 100)) {
      console.error('[withdrawals] amount from Moolre does not match', { reference: w.reference });
      throw failure('Moolre reported a different amount for this withdrawal. Check it in the Moolre portal.', 502);
    }
    await settle(w.reference, 'Paid', status, actorId);
  } else if (status.status === 'failed') {
    await settle(w.reference, 'Failed', status, actorId);
  } else {
    await prisma.hotelWithdrawal.updateMany({ where: { reference: w.reference, status: 'Pending' }, data: { providerCode: status.code } });
  }
  return true;
}

export async function refreshOpenWithdrawals() {
  if (!payoutConfig()) return;
  const open = await prisma.hotelWithdrawal.findMany({ where: { status: 'Pending', createdAt: { lt: new Date(Date.now() - 30_000) } }, orderBy: { updatedAt: 'asc' }, take: 20, select: { reference: true } });
  for (const { reference } of open) {
    try { await refreshWithdrawal(reference); } catch { console.warn('[withdrawals] status check failed; will retry', { reference }); }
  }
}

// ---------- Super Admin ----------

export async function getPayoutOverview() {
  const mode = payoutMode();
  const config = payoutConfig();
  const [sums, recent, open, switches, balanceAtMoolre] = await Promise.all([
    prisma.hotelWalletEntry.groupBy({ by: ['propertyId'], where: { mode }, _sum: { amount: true } }),
    prisma.hotelWithdrawal.findMany({ where: { mode, status: { not: 'Pending' } }, orderBy: { withdrawalId: 'desc' }, take: 100 }),
    prisma.hotelWithdrawal.findMany({ where: { mode, status: 'Pending' }, orderBy: { withdrawalId: 'asc' } }),
    payoutSwitches(),
    config ? moolreBalance(config) : null,
  ]);
  const shown = [...open, ...recent];
  const ids = [...new Set([...sums.map(s => s.propertyId), ...shown.map(w => w.propertyId)])];
  const properties = await prisma.property.findMany({ where: { propertyId: { in: ids } }, select: { propertyId: true, propertyName: true } });
  const nameOf = (id: number) => properties.find(p => p.propertyId === id)?.propertyName || `Deleted hotel #${id}`;
  const owed = round2(sums.reduce((total, s) => total + Math.max(0, Number(s._sum.amount || 0)), 0));
  return {
    mode, paused: switches.paused, liveEnabled: switches.liveEnabled, owed, moolreBalance: balanceAtMoolre,
    shortfall: balanceAtMoolre !== null && balanceAtMoolre < owed ? round2(owed - balanceAtMoolre) : 0,
    setup: { privateKey: Boolean(config), proxy: Boolean(process.env.PAYOUT_PROXY_URL?.trim()) },
    hotels: sums.map(s => ({ propertyId: s.propertyId, name: nameOf(s.propertyId), balance: round2(Number(s._sum.amount || 0)) })).sort((a, b) => b.balance - a.balance),
    withdrawals: shown.map(w => ({ withdrawalId: w.withdrawalId, hotel: nameOf(w.propertyId), amount: Number(w.amount), channel: w.channel, receiver: maskNumber(w.receiver), holderName: w.holderName, status: w.status, code: w.providerCode, reference: w.reference, createdAt: w.createdAt })),
  };
}

export async function setPayoutsPaused(adminId: number, paused: unknown) {
  if (typeof paused !== 'boolean') throw failure('Choose paused or running.');
  await prisma.$transaction(async tx => {
    await tx.payoutSettings.upsert({ where: { id: 1 }, create: { id: 1, paused, updatedBy: adminId }, update: { paused, updatedBy: adminId } });
    await tx.auditLog.create({ data: { userId: adminId, entityType: 'PayoutSettings', action: paused ? 'PayoutsPaused' : 'PayoutsResumed', newData: { paused } } });
  });
  return { paused };
}

/** Real money may leave the wallet. Turning it on needs the admin's password; turning it off never does. */
export async function setLivePayouts(adminId: number, input: any) {
  const enabled = input?.enabled;
  if (typeof enabled !== 'boolean') throw failure('Choose on or off.');
  if (enabled) {
    const admin = await prisma.user.findUniqueOrThrow({ where: { userId: adminId }, select: { passwordHash: true } });
    await requirePassword(adminId, admin.passwordHash, input?.password);
  }
  await prisma.$transaction(async tx => {
    await tx.payoutSettings.upsert({ where: { id: 1 }, create: { id: 1, liveEnabled: enabled, updatedBy: adminId }, update: { liveEnabled: enabled, updatedBy: adminId } });
    await tx.auditLog.create({ data: { userId: adminId, entityType: 'PayoutSettings', action: enabled ? 'LivePayoutsEnabled' : 'LivePayoutsDisabled', newData: { enabled } } });
  });
  return getPayoutOverview();
}

/** Opening balances, and money already paid to a hotel outside the app. */
export async function adjustWallet(adminId: number, input: any) {
  const propertyId = Number(input?.propertyId);
  const amount = Number(input?.amount);
  const reason = String(input?.reason || '').trim();
  if (!Number.isInteger(propertyId) || !(await prisma.property.findUnique({ where: { propertyId }, select: { propertyId: true } }))) throw failure('Choose a hotel.');
  if (!Number.isFinite(amount) || amount === 0 || Math.abs(amount) > 10_000_000 || !twoDecimals(amount)) throw failure('Enter an amount with no more than 2 decimals. Use a minus sign to reduce the balance.');
  if (reason.length < 5 || reason.length > 300) throw failure('Give a reason of 5 to 300 characters.');
  const admin = await prisma.user.findUniqueOrThrow({ where: { userId: adminId }, select: { passwordHash: true } });
  await requirePassword(adminId, admin.passwordHash, input?.password);
  const mode = payoutMode();
  await prisma.$transaction(async tx => {
    await lockWallet(tx, propertyId);
    if (amount < 0 && round2((await walletBalance(tx, propertyId, mode)) + amount) < 0) throw failure('This would make the hotel balance negative.');
    await tx.hotelWalletEntry.create({ data: { propertyId, mode, type: 'Adjustment', amount, reference: `ADJ-${randomUUID()}`, note: reason, createdBy: adminId } });
    await tx.auditLog.create({ data: { userId: adminId, propertyId, entityType: 'HotelWallet', action: 'WalletAdjusted', newData: { amount, reason, mode } } });
  });
  return getPayoutOverview();
}

async function withdrawalById(id: unknown) {
  const withdrawalId = Number(id);
  const w = Number.isInteger(withdrawalId) ? await prisma.hotelWithdrawal.findUnique({ where: { withdrawalId } }) : null;
  if (!w) throw failure('Withdrawal not found.', 404);
  if (w.mode !== payoutMode()) throw failure(`This is a ${w.mode} withdrawal and the server is in ${payoutMode()} mode.`, 409);
  return w;
}

export async function adminCheck(adminId: number, id: unknown) {
  await refreshWithdrawal((await withdrawalById(id)).reference, adminId);
  return getPayoutOverview();
}

/** Moolre never received it (e.g. the server restarted): send again with the SAME reference. */
export async function adminResend(adminId: number, id: unknown) {
  const w = await withdrawalById(id);
  if (w.status !== 'Pending') throw failure('Only a pending withdrawal can be sent again.', 409);
  const switches = await payoutSwitches();
  if (!switches.allowed || switches.paused) throw failure('Withdrawals are paused or not switched on.', 409);
  if (Date.now() - w.createdAt.getTime() < 2 * 60 * 1000) throw failure('Wait 2 minutes before sending this again.', 409);
  const config = requireConfig();
  if ((await checkPayout(config, w.reference, w.mode as PayoutMode)).status !== 'not_found') {
    await refreshWithdrawal(w.reference, adminId);
    return getPayoutOverview();
  }
  await prisma.auditLog.create({ data: { userId: adminId, propertyId: w.propertyId, entityType: 'Withdrawal', entityId: w.withdrawalId, action: 'WithdrawalResent', newData: { reference: w.reference, amount: Number(w.amount) } } });
  const result = await sendPayout(config, { channel: w.channel, receiver: w.receiver, amount: Number(w.amount), reference: w.reference, mode: w.mode as PayoutMode });
  await recordSend(w.reference, result, false, adminId);
  return getPayoutOverview();
}
