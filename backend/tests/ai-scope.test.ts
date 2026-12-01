import { afterAll, beforeEach, expect, jest, test } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const db: any = { reservation: { findMany: jest.fn<any>() } };
jest.mock('../src/shared/utils/prisma', () => ({ prisma: db }));
jest.mock('../src/modules/ai/ai.service', () => ({ settings: jest.fn<any>().mockResolvedValue({ salesEnabled: false, hotelEnabled: true, enabledPropertyIds: [1] }), chat: jest.fn<any>() }));
jest.mock('../src/modules/property/website-domain.service', () => ({
  isCentralWebsiteHost: (host: string) => host === 'hideout24.com',
  defaultHotelHostname: (code: string) => `${code}.hideout24.com`,
  resolveWebsiteHostname: jest.fn<any>(),
}));
// 'Bearer expired' fails like a bad token; 'Bearer other-hotel' is a hotel_guest token for another hotel.
jest.mock('../src/modules/public/public.routes', () => ({ requireBookingGuest: async (req: any, res: any, next: any) => {
  if (req.headers.authorization === 'Bearer expired') { res.status(401).json({ success: false }); return; }
  req.bookingGuest = { guestId: 7, fullName: 'Ama Mensah', phone: '0241234567', email: 'ama@example.com' };
  req.guestPropertyId = req.headers.authorization === 'Bearer other-hotel' ? 2 : null; next();
} }));
jest.mock('../src/modules/payment/guest-payment-attempt.service', () => ({ checkGuestPaymentStatus: jest.fn<any>() }));
jest.mock('../src/shared/middleware/auth.middleware', () => ({ authenticate: (_req: any, _res: any, next: any) => next(), requirePlatformAdmin: (_req: any, _res: any, next: any) => next() }));

import aiRoutes, { aiAdminRoutes } from '../src/modules/ai/ai.routes';
import { chat } from '../src/modules/ai/ai.service';
import { resolveWebsiteHostname } from '../src/modules/property/website-domain.service';
import { checkGuestPaymentStatus } from '../src/modules/payment/guest-payment-attempt.service';
import { bookingStage } from '../src/modules/ai/ai.routes';
const paymentStatus = checkGuestPaymentStatus as jest.Mock<any>;
const resolve = resolveWebsiteHostname as jest.Mock<any>;
const mockChat = chat as jest.Mock<any>;
const app = express(); app.use(express.json()); app.use('/ai', aiRoutes); app.use('/platform/ai', aiAdminRoutes);
const originalFetch = global.fetch;
afterAll(() => { global.fetch = originalFetch; });

beforeEach(() => { jest.clearAllMocks(); resolve.mockResolvedValue({ propertyId: 1, propertyCode: 'hotel-one' }); db.reservation.findMany.mockResolvedValue([]); mockChat.mockResolvedValue({ answer: 'Hello' }); });

test('hotel chat derives its hostname from the site, not the supplied hotel ID', async () => {
  const response = await request(app).post('/ai/hotel').set('Origin', 'https://hideout24.com').send({ propertyCode: 'hotel-one', propertyId: 999, message: 'Rooms?' });
  expect(response.status).toBe(200);
  expect(mockChat).toHaveBeenCalledWith(expect.objectContaining({ kind: 'hotel', hostname: 'hotel-one.hideout24.com' }));
  expect(mockChat).not.toHaveBeenCalledWith(expect.objectContaining({ propertyId: 999 }));
});

test('hotel chat refuses a code that does not match the resolved website', async () => {
  const response = await request(app).post('/ai/hotel').set('Origin', 'https://hideout24.com').send({ propertyCode: 'hotel-two', message: 'Rooms?' });
  expect(response.status).toBe(404);
  expect(mockChat).not.toHaveBeenCalled();
});

test('reservation lookup always scopes both hotel and verified guest', async () => {
  const response = await request(app).get('/ai/hotel/reservations?propertyCode=hotel-one').set('Origin', 'https://hideout24.com');
  expect(response.status).toBe(200);
  expect(db.reservation.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { propertyId: 1, platformGuestId: 7, source: 'Website' } }));
});

test('rejects a mismatch between central-site property code and resolved hotel', async () => {
  const response = await request(app).get('/ai/hotel/reservations?propertyCode=hotel-two').set('Origin', 'https://hideout24.com');
  expect(response.status).toBe(404);
  expect(db.reservation.findMany).not.toHaveBeenCalled();
});

test('rejects an unknown hotel before any model call or private lookup', async () => {
  resolve.mockResolvedValue(null);
  const response = await request(app).get('/ai/hotel/reservations?propertyCode=missing').set('Origin', 'https://hideout24.com');
  expect(response.status).toBe(404);
  expect(db.reservation.findMany).not.toHaveBeenCalled();
});

const bookingId = '0b6f1d2e-3c4a-4b5c-8d9e-0f1a2b3c4d5e';
const ask = (auth?: string, body: Record<string, unknown> = {}) => {
  const call = request(app).post('/ai/hotel').set('Origin', 'https://hideout24.com');
  if (auth) call.set('Authorization', auth);
  return call.send({ propertyCode: 'hotel-one', message: 'Book a room', ...body });
};

test('logged-out visitor: the assistant still answers and is told only that the guest is signed out', async () => {
  const response = await ask(undefined, { reservationId: bookingId });
  expect(response.status).toBe(200);
  expect(response.body.data.signedIn).toBe(false);
  expect(mockChat).toHaveBeenCalledWith(expect.objectContaining({ signedIn: false, bookingStage: null }));
  expect(paymentStatus).not.toHaveBeenCalled();
});

test('logged-in guest: the model gets a yes/no flag, never the token or personal details', async () => {
  const response = await ask('Bearer good');
  expect(response.body.data.signedIn).toBe(true);
  const input = mockChat.mock.calls[0][0] as any;
  expect(input.signedIn).toBe(true);
  expect(JSON.stringify(input)).not.toMatch(/Bearer|good|Ama|0241234567|ama@example|"guestId"/);
});

test('an expired token or one for another hotel counts as signed out, and the chat still works', async () => {
  for (const auth of ['Bearer expired', 'Bearer other-hotel']) {
    mockChat.mockClear();
    const response = await ask(auth, { reservationId: bookingId });
    expect(response.status).toBe(200);
    expect(response.body.data.signedIn).toBe(false);
    expect(mockChat).toHaveBeenCalledWith(expect.objectContaining({ signedIn: false }));
  }
  expect(paymentStatus).not.toHaveBeenCalled();
});

test('a prepared booking status comes from the existing payment-status service for the verified guest', async () => {
  paymentStatus.mockResolvedValue({ status: 'unpaid', providerStatus: 'failed', reservationId: bookingId, bookingStatus: 'Pending', confirmationCode: 'RES-ABC', amountPaid: 0, balanceDue: 300, message: 'm' });
  const response = await ask('Bearer good', { reservationId: bookingId });
  expect(paymentStatus).toHaveBeenCalledWith('hotel-one', bookingId, 7);
  expect(mockChat).toHaveBeenCalledWith(expect.objectContaining({ bookingStage: 'payment_failed_can_retry' }));
  expect(response.body.data.booking).toEqual(expect.objectContaining({ status: 'unpaid', balanceDue: 300 }));
});

test('a malformed booking id is never looked up, and a lookup failure does not break the chat', async () => {
  await ask('Bearer good', { reservationId: "1' OR 1=1" });
  expect(paymentStatus).not.toHaveBeenCalled();
  paymentStatus.mockRejectedValue(Object.assign(new Error('Booking not found.'), { statusCode: 404 }));
  const response = await ask('Bearer good', { reservationId: bookingId });
  expect(response.status).toBe(200);
  expect(response.body.data.booking).toBeNull();
});

test('only the verified payment status decides the stage told to the model', () => {
  expect(bookingStage({ status: 'paid' })).toBe('payment_confirmed');
  expect(bookingStage({ status: 'pending' })).toBe('payment_in_progress');
  expect(bookingStage({ status: 'otp_required' })).toBe('payment_in_progress');
  expect(bookingStage({ status: 'unknown' })).toBe('payment_in_progress');
  expect(bookingStage({ status: 'released' })).toBe('expired_room_released');
  expect(bookingStage({ status: 'unpaid', providerStatus: 'failed' })).toBe('payment_failed_can_retry');
  expect(bookingStage({ status: 'unpaid' })).toBe('awaiting_payment');
});

test('My Bookings in chat lists balance due for the verified guest at this hotel only', async () => {
  db.reservation.findMany.mockResolvedValue([{ reservationId: bookingId, confirmationCode: 'RES-ABC', status: 'Pending', totalAmount: '300.50', amountPaid: '100', checkInDate: new Date(), checkOutDate: new Date(), reservationRooms: [] }]);
  const response = await request(app).get('/ai/hotel/reservations?propertyCode=hotel-one').set('Origin', 'https://hideout24.com');
  expect(response.body.data[0]).toEqual(expect.objectContaining({ totalAmount: 300.5, amountPaid: 100, balanceDue: 200.5 }));
});

test('admin model dropdown catalog includes text models and excludes image-only models', async () => {
  global.fetch = jest.fn<any>().mockResolvedValue({ ok: true, json: async () => ({ data: [
    { id: 'openai/text-model', name: 'Text Model', architecture: { input_modalities: ['text'], output_modalities: ['text'] }, pricing: { prompt: '0.000001', completion: '0.000002' } },
    { id: 'openai/image-model', name: 'Image Model', architecture: { input_modalities: ['text'], output_modalities: ['image'] }, pricing: { prompt: '0.000001', completion: '0.000002' } },
  ] }) });
  const response = await request(app).get('/platform/ai/models');
  expect(response.status).toBe(200);
  expect(response.body.data).toEqual([{ id: 'openai/text-model', name: 'Text Model', inputUsdPerMillion: 1, outputUsdPerMillion: 2 }]);
});
