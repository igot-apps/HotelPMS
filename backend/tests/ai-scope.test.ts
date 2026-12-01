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
jest.mock('../src/modules/public/public.routes', () => ({ requireBookingGuest: (req: any, _res: any, next: any) => { req.bookingGuest = { guestId: 7 }; req.guestPropertyId = null; next(); } }));
jest.mock('../src/shared/middleware/auth.middleware', () => ({ authenticate: (_req: any, _res: any, next: any) => next(), requirePlatformAdmin: (_req: any, _res: any, next: any) => next() }));

import aiRoutes, { aiAdminRoutes } from '../src/modules/ai/ai.routes';
import { chat } from '../src/modules/ai/ai.service';
import { resolveWebsiteHostname } from '../src/modules/property/website-domain.service';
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

test('admin model dropdown catalog includes text models and excludes image-only models', async () => {
  global.fetch = jest.fn<any>().mockResolvedValue({ ok: true, json: async () => ({ data: [
    { id: 'openai/text-model', name: 'Text Model', architecture: { input_modalities: ['text'], output_modalities: ['text'] }, pricing: { prompt: '0.000001', completion: '0.000002' } },
    { id: 'openai/image-model', name: 'Image Model', architecture: { input_modalities: ['text'], output_modalities: ['image'] }, pricing: { prompt: '0.000001', completion: '0.000002' } },
  ] }) });
  const response = await request(app).get('/platform/ai/models');
  expect(response.status).toBe(200);
  expect(response.body.data).toEqual([{ id: 'openai/text-model', name: 'Text Model', inputUsdPerMillion: 1, outputUsdPerMillion: 2 }]);
});
