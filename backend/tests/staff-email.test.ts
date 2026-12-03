import { jest, test, expect, beforeEach, afterEach } from '@jest/globals';
import { buildStaffInvitation, deliverStaffInvitation, deliverStaffPasswordReset, hotelSender } from '../src/shared/utils/staffEmail';
import { Resend } from 'resend';

jest.mock('resend', () => ({ Resend: jest.fn() }));
const send = jest.fn<any>();

let saved: NodeJS.ProcessEnv;
beforeEach(() => { saved = { ...process.env }; process.env.STAFF_EMAIL_MODE = 'simulation'; send.mockReset(); (Resend as jest.Mock).mockImplementation(() => ({ emails: { send } })); });
afterEach(() => { process.env = saved; });

test.each([undefined, 'http://localhost:5173', 'http://127.0.0.1:5173/'])('production invitation avoids local origin %s', async origin => {
  process.env.NODE_ENV = 'production';
  if (origin === undefined) delete process.env.FRONTEND_URL; else process.env.FRONTEND_URL = origin;
  const preview = await deliverStaffInvitation('staff@example.test', 'fixture-token');
  expect(preview).toMatchObject({ mode: 'simulation', setupUrl: 'https://hotelpms-frontend.onrender.com/staff/setup#fixture-token' });
});
test('honors a configured hosted frontend and removes trailing slashes', async () => {
  process.env.NODE_ENV = 'production'; process.env.FRONTEND_URL = ' https://example.test/// ';
  const preview = await deliverStaffInvitation('staff@example.test', 'fixture-token');
  expect(preview).toMatchObject({ mode: 'simulation', setupUrl: 'https://example.test/staff/setup#fixture-token' });
});
test('keeps local development links local', async () => {
  process.env.NODE_ENV = 'development'; delete process.env.FRONTEND_URL;
  expect(await deliverStaffInvitation('staff@example.test', 'fixture-token')).toMatchObject({ mode: 'simulation', setupUrl: 'http://localhost:5173/staff/setup#fixture-token' });
});
test('still requires explicit simulation mode in production', async () => {
  process.env.NODE_ENV = 'production'; delete process.env.STAFF_EMAIL_MODE;
  delete process.env.RESEND_API_KEY; delete process.env.RESEND_FROM_EMAIL;
  await expect(deliverStaffInvitation('staff@example.test', 'fixture-token')).rejects.toThrow('requires RESEND_API_KEY and RESEND_FROM_EMAIL');
});
test('sends a private setup link with Resend and returns only a delivery ID', async () => {
  delete process.env.STAFF_EMAIL_MODE;
  process.env.RESEND_API_KEY = 'fixture-key';
  process.env.RESEND_FROM_EMAIL = 'HideOut24 <staff@mail.example.test>';
  process.env.FRONTEND_URL = 'https://hotel.example.test';
  send.mockResolvedValue({ data: { id: 'email-123' }, error: null });
  const delivery = await deliverStaffInvitation('staff@example.test', 'fixture-token', 'unique-token-hash');
  expect(send).toHaveBeenCalledWith(expect.objectContaining({
    to: ['staff@example.test'],
    from: 'HideOut24 <staff@mail.example.test>',
    idempotencyKey: 'staff-invitation/unique-token-hash',
    text: expect.stringContaining('https://hotel.example.test/staff/setup#fixture-token'),
  }));
  expect(delivery).toEqual({ mode: 'resend', to: 'staff@example.test', emailId: 'email-123' });
  expect(JSON.stringify(delivery)).not.toContain('fixture-token');
});
test('rejects a Resend API error', async () => {
  delete process.env.STAFF_EMAIL_MODE;
  process.env.RESEND_API_KEY = 'fixture-key';
  process.env.RESEND_FROM_EMAIL = 'staff@mail.example.test';
  send.mockResolvedValue({ data: null, error: { message: 'Invalid sender' } });
  await expect(deliverStaffInvitation('staff@example.test', 'fixture-token')).rejects.toThrow('Invalid sender');
});

const FROM = 'HideOut24 <staff@hideout24.com>';
test.each([
  ['OB-hotel', '"OB-hotel" <ob-hotel@hideout24.com>'],
  ['Hôtel Élite & Spa', '"Hôtel Élite & Spa" <hotel-elite-spa@hideout24.com>'],
  ['Support', '"Support" <staff@hideout24.com>'],
  ['Evil" <a@evil.test>\r\nBcc: x', '"Evil aevil.test Bcc: x" <evil-aevil-test-bcc-x@hideout24.com>'],
  ['Hide Out 24 Security', FROM], ['东京', FROM], ['', FROM], [null, FROM],
])('builds a safe sender for %j', (name, expected) => { expect(hotelSender(FROM, name)).toBe(expected); });
test("keeps Resend's shared test address", () => { expect(hotelSender('onboarding@resend.dev', 'OB-hotel')).toBe('"OB-hotel" <onboarding@resend.dev>'); });
test('invitation names the hotel, person, role and inviter, with replies to the inviter', async () => {
  delete process.env.STAFF_EMAIL_MODE; process.env.RESEND_API_KEY = 'fixture-key'; process.env.RESEND_FROM_EMAIL = 'staff@hideout24.com';
  send.mockResolvedValue({ data: { id: 'x' }, error: null });
  await deliverStaffInvitation('s@example.test', 't', undefined, { hotelName: 'OB-hotel', staffName: 'Ama', role: 'Receptionist', inviterName: 'Obinim', replyTo: 'boss@example.test' });
  const sent: any = send.mock.calls[0][0];
  expect(sent).toMatchObject({ from: '"OB-hotel" <ob-hotel@hideout24.com>', replyTo: 'boss@example.test', subject: 'Obinim invited you to join OB-hotel' });
  for (const part of ['Hello Ama', 'Receptionist', '24 hours', 'Sent by HideOut24 for OB-hotel']) { expect(sent.text).toContain(part); expect(sent.html).toContain(part); }
});
test('never uses an invalid reply address', async () => {
  delete process.env.STAFF_EMAIL_MODE; process.env.RESEND_API_KEY = 'fixture-key'; process.env.RESEND_FROM_EMAIL = 'staff@hideout24.com';
  send.mockResolvedValue({ data: { id: 'x' }, error: null });
  await deliverStaffInvitation('s@example.test', 't', undefined, { hotelName: 'H', replyTo: 'a@b.test, c@d.test' });
  expect(send.mock.calls[0][0]).not.toHaveProperty('replyTo');
});
test('escapes names in the html and keeps the subject on one line', () => {
  const mail = buildStaffInvitation('https://x.test/staff/setup#t', { hotelName: 'A<script>\r\nB', staffName: '<b>Ama</b>', inviterName: 'O\nK' });
  expect(mail.html).not.toContain('<script>'); expect(mail.html).not.toContain('<b>Ama');
  expect(mail.subject).not.toMatch(/[\r\n]/);
});
test('password reset uses the hotel sender and has no reply address', async () => {
  delete process.env.STAFF_EMAIL_MODE; process.env.RESEND_API_KEY = 'fixture-key'; process.env.RESEND_FROM_EMAIL = 'staff@hideout24.com';
  send.mockResolvedValue({ data: { id: 'x' }, error: null });
  await deliverStaffPasswordReset('s@example.test', 'tok', { hotelName: 'OB-hotel', staffName: 'Ama' });
  const sent: any = send.mock.calls[0][0];
  expect(sent).toMatchObject({ from: '"OB-hotel" <ob-hotel@hideout24.com>', subject: 'Reset your OB-hotel staff password' });
  expect(sent.text).toContain('/staff/reset-password#tok'); expect(sent.html).toContain('30 minutes'); expect(sent).not.toHaveProperty('replyTo');
});
