import { Router } from 'express';
import { createHash, randomInt, randomUUID } from 'crypto';
import { authenticate, AuthRequest } from '../../shared/middleware/auth.middleware';
import { prisma } from '../../shared/utils/prisma';
import { normalizeGhanaPhoneNumber } from '../../shared/utils/ghanaPhone';
import { createMoolreReference, isMoolreSmsConfigured, MoolreSmsError, sendMoolreSms } from './moolre-sms.service';

// Optional SMS code check of a walk-in guest's phone number, started by staff from the booking form.
const router = Router();
router.use(authenticate);

const PURPOSE = 'staff-walkin';
const CODE_LIFETIME_MS = 10 * 60 * 1000;
const RESEND_WAIT_MS = 45 * 1000;
const MAX_ATTEMPTS = 5;

const hashCode = (id: string, code: string) =>
  createHash('sha256').update(`${PURPOSE}:${id}:${code}:${process.env.JWT_SECRET || ''}`).digest('hex');

router.post('/send', async (req: AuthRequest, res) => {
  const phone = normalizeGhanaPhoneNumber(req.body?.phone);
  if (!phone) return res.status(400).json({ success: false, message: 'Enter a valid Ghana phone number.' });
  try {
    const recent = await prisma.guestPhoneChallenge.findFirst({ where: { phone, purpose: PURPOSE, createdAt: { gt: new Date(Date.now() - RESEND_WAIT_MS) } } });
    if (recent) return res.status(429).json({ success: false, message: 'A code was just sent. Wait a few seconds before sending another.' });
    const property = await prisma.property.findUnique({ where: { propertyId: req.user!.propertyId }, select: { propertyName: true } });
    const id = randomUUID();
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const live = isMoolreSmsConfigured();
    const reference = createMoolreReference(`walkin-verify-${id}`);
    await prisma.guestPhoneChallenge.create({ data: {
      id, phone, purpose: PURPOSE, codeHash: hashCode(id, code), expiresAt: new Date(Date.now() + CODE_LIFETIME_MS),
      smsProvider: live ? 'moolre' : 'simulation', smsReference: reference, smsState: live ? 'pending' : 'simulated',
    } });
    if (live) {
      try {
        await sendMoolreSms({ recipient: phone, reference, message: `${property?.propertyName || 'Hotel'}: Your verification code is ${code}. Give it to the front desk to confirm your number.` });
        await prisma.guestPhoneChallenge.update({ where: { id }, data: { smsState: 'accepted', smsAcceptedAt: new Date() } });
      } catch (error) {
        const ambiguous = error instanceof MoolreSmsError && error.ambiguous;
        await prisma.guestPhoneChallenge.update({ where: { id }, data: { smsState: ambiguous ? 'uncertain' : 'failed' } });
        return res.status(502).json({ success: false, message: ambiguous ? 'SMS may not have been sent. Wait a moment, then try again.' : 'The SMS could not be sent. Check the number or skip verification.' });
      }
    }
    // Without a live SMS provider the code is shown on screen so the flow can be tested.
    return res.json({ success: true, data: { challengeId: id, mode: live ? 'live' : 'simulation', ...(live ? {} : { simulatedCode: code }) } });
  } catch {
    return res.status(500).json({ success: false, message: 'Could not send the verification code.' });
  }
});

router.post('/verify', async (req: AuthRequest, res) => {
  const challengeId = String(req.body?.challengeId || '');
  const code = String(req.body?.code || '').replace(/\D/g, '');
  if (!challengeId || code.length !== 6) return res.status(400).json({ success: false, message: 'Enter the 6-digit code.' });
  try {
    const challenge = await prisma.guestPhoneChallenge.findFirst({ where: { id: challengeId, purpose: PURPOSE } });
    if (!challenge || challenge.consumedAt || challenge.expiresAt < new Date()) return res.status(400).json({ success: false, message: 'This code has expired. Send a new one.' });
    if (challenge.attempts >= MAX_ATTEMPTS) return res.status(429).json({ success: false, message: 'Too many wrong codes. Send a new one.' });
    // A late SMS from an earlier send still counts: accept any unexpired code for this number.
    const active = await prisma.guestPhoneChallenge.findMany({ where: { phone: challenge.phone, purpose: PURPOSE, consumedAt: null, expiresAt: { gt: new Date() }, attempts: { lt: MAX_ATTEMPTS } } });
    const matched = active.find(entry => entry.codeHash === hashCode(entry.id, code));
    if (!matched) {
      await prisma.guestPhoneChallenge.update({ where: { id: challenge.id }, data: { attempts: { increment: 1 } } });
      return res.status(400).json({ success: false, message: 'That code is not correct.' });
    }
    await prisma.$transaction([
      prisma.guestPhoneChallenge.updateMany({ where: { id: { in: active.map(entry => entry.id) } }, data: { consumedAt: new Date() } }),
      prisma.auditLog.create({ data: {
        propertyId: req.user!.propertyId, userId: req.user!.userId, entityType: 'Guest', action: 'GuestPhoneVerifiedBySms',
        newData: { phone: challenge.phone, provider: challenge.smsProvider },
      } }),
    ]);
    return res.json({ success: true, data: { verified: true, phone: challenge.phone } });
  } catch {
    return res.status(500).json({ success: false, message: 'Could not check the code.' });
  }
});

export default router;
