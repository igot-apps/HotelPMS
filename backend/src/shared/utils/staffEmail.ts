import { Resend } from 'resend';
import { getFrontendBaseUrl } from './frontend-url';

export type StaffInvitationDelivery =
  | { mode: 'simulation'; to: string; subject: string; setupUrl: string }
  | { mode: 'resend'; to: string; emailId: string }
  | { mode: 'failed'; to: string; message: string };

/** Who the email is from and for. Everything is optional: missing details fall back to neutral wording. */
export type StaffEmailDetails = {
  hotelName?: string | null; staffName?: string | null; role?: string | null;
  inviterName?: string | null; replyTo?: string | null;
};

// Addresses a hotel must never send from, so it cannot pose as the platform or a system mailbox.
const RESERVED = new Set(['admin', 'administrator', 'abuse', 'accounts', 'billing', 'bookings', 'contact', 'finance', 'help', 'hello', 'hostmaster', 'info', 'legal',
  'mail', 'mailer-daemon', 'no-reply', 'noreply', 'notifications', 'owner', 'payments', 'postmaster', 'privacy', 'root', 'sales', 'security', 'staff', 'superadmin', 'support', 'system', 'team', 'webmaster']);
const clean = (value: unknown, max = 80) => typeof value === 'string'
  ? value.replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim() : '';
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;

/** "OB-hotel" + staff@hideout24.com → "OB-hotel" <ob-hotel@hideout24.com>. Only the verified domain is ever used. */
export function hotelSender(from: string, hotelName?: string | null): string {
  const address = (from.match(/<([^<>]+)>\s*$/)?.[1] || from).trim();
  const domain = address.split('@')[1];
  const name = clean(hotelName).replace(/["\\<>@]/g, '').trim();
  const slug = name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 50).replace(/^-+|-+$/g, '');
  if (!domain || !slug || /hideout\s*24/i.test(name.normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, ''))) return from;
  // A reserved name, or Resend's shared test domain, keeps the normal address under the hotel's name.
  return `"${name}" <${RESERVED.has(slug) || /^resend\.dev$/i.test(domain) ? address : `${slug}@${domain}`}>`;
}

function layout(hotel: string, heading: string, paragraphs: string[], button: string, url: string, notes: string) {
  const sans = "font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif";
  const footer = hotel ? `Sent by HideOut24 for ${escapeHtml(hotel)}` : 'Sent by HideOut24';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(heading)}</title></head>
<body style="margin:0;padding:0;background:#f4efe4"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4efe4"><tr><td align="center" style="padding:24px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;overflow:hidden;${sans};color:#0c2a21;font-size:16px;line-height:1.5">
<tr><td style="background:#0c2a21;color:#ffffff;padding:20px 24px;font-family:Fraunces,Georgia,serif;font-size:22px;font-weight:600;word-break:break-word">${escapeHtml(hotel || 'HideOut24')}</td></tr>
<tr><td style="padding:24px"><h1 style="margin:0 0 16px;font-family:Fraunces,Georgia,serif;font-size:24px;line-height:1.25;font-weight:600">${escapeHtml(heading)}</h1>
${paragraphs.map(text => `<p style="margin:0 0 16px;word-break:break-word">${text}</p>`).join('\n')}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px"><tr><td style="background:#047857;border-radius:10px"><a href="${url}" style="display:inline-block;padding:13px 24px;color:#ffffff;font-weight:600;text-decoration:none">${button}</a></td></tr></table>
<p style="margin:0 0 16px;font-size:14px">${notes}</p>
<p style="margin:0;font-size:13px;word-break:break-all">Button not working? Copy this link:<br><a href="${url}" style="color:#047857">${url}</a></p></td></tr>
<tr><td style="border-top:1px solid #e5decf;padding:16px 24px;font-size:13px">${footer}</td></tr></table></td></tr></table></body></html>`;
}

export function buildStaffInvitation(setupUrl: string, details: StaffEmailDetails = {}) {
  const hotel = clean(details.hotelName), staff = clean(details.staffName), role = clean(details.role, 40), inviter = clean(details.inviterName);
  const subject = !hotel ? 'Set up your hotel staff account' : inviter ? `${inviter} invited you to join ${hotel}` : `You're invited to join ${hotel}`;
  const greeting = staff ? `Hello ${staff},` : 'Hello,';
  const place = hotel || "your hotel's staff account";
  const as = role ? ` as a ${role}` : '';
  const notes = 'This link expires in 24 hours and can be used once. If you were not expecting this invitation, you can ignore this email.';
  return {
    subject,
    text: `${greeting}\n\n${inviter ? `${inviter} has invited you` : 'You have been invited'} to join ${place}${as}. Open this link to set your password:\n\n${setupUrl}\n\n${notes}\n\nSent by HideOut24${hotel ? ` for ${hotel}` : ''}`,
    html: layout(hotel, hotel ? `Join ${hotel}` : 'Set up your staff account', [escapeHtml(greeting),
      `${inviter ? `${escapeHtml(inviter)} has invited you` : 'You have been invited'} to join <strong>${escapeHtml(place)}</strong>${role ? ` as a <strong>${escapeHtml(role)}</strong>` : ''}.`], 'Set your password', setupUrl, notes),
  };
}

export function buildStaffPasswordReset(resetUrl: string, details: StaffEmailDetails = {}) {
  const hotel = clean(details.hotelName), staff = clean(details.staffName);
  const greeting = staff ? `Hello ${staff},` : 'Hello,';
  const ask = `We received a request to reset your ${hotel ? `${hotel} staff` : 'hotel staff'} password.`;
  const notes = 'The link expires in 30 minutes and can be used once. If you did not request this, ignore this email.';
  return {
    subject: hotel ? `Reset your ${hotel} staff password` : 'Reset your hotel staff password',
    text: `${greeting}\n\n${ask} Open this link:\n\n${resetUrl}\n\n${notes}\n\nSent by HideOut24${hotel ? ` for ${hotel}` : ''}`,
    html: layout(hotel, 'Reset your password', [escapeHtml(greeting), escapeHtml(ask)], 'Reset password', resetUrl, notes),
  };
}

export async function deliverStaffInvitation(email: string, token: string, invitationId?: string, details: StaffEmailDetails = {}): Promise<StaffInvitationDelivery> {
  const setupUrl = `${getFrontendBaseUrl()}/staff/setup#${token}`;
  const message = buildStaffInvitation(setupUrl, details);
  if (process.env.STAFF_EMAIL_MODE === 'simulation') {
    return { mode: 'simulation', to: email, subject: message.subject, setupUrl };
  }

  const key = process.env.RESEND_API_KEY?.trim();
  const from = process.env.RESEND_FROM_EMAIL?.trim();
  if (!key || !from) {
    throw new Error('Staff email delivery requires RESEND_API_KEY and RESEND_FROM_EMAIL.');
  }
  if (process.env.NODE_ENV === 'production' && /@resend\.dev\b/i.test(from)) {
    throw new Error('Use a verified sending domain for production staff email.');
  }

  const resend = new Resend(key);
  const replyTo = details.replyTo?.trim();
  const { data, error } = await resend.emails.send({
    from: hotelSender(from, details.hotelName),
    to: [email],
    ...message,
    ...(replyTo && EMAIL.test(replyTo) ? { replyTo } : {}),
    ...(invitationId ? { idempotencyKey: `staff-invitation/${invitationId}` } : {}),
  });
  if (error || !data?.id) {
    throw new Error(`Could not send staff invitation: ${error?.message || 'Resend returned no email ID.'}`);
  }
  console.info('Staff invitation accepted by Resend', { emailId: data.id });
  return { mode: 'resend', to: email, emailId: data.id };
}

export async function deliverStaffPasswordReset(email: string, token: string, details: StaffEmailDetails = {}): Promise<void> {
  const resetUrl = `${getFrontendBaseUrl()}/staff/reset-password#${token}`;
  if (process.env.STAFF_EMAIL_MODE === 'simulation') {
    console.info('Staff password reset simulation requested', { to: email });
    return;
  }
  const key = process.env.RESEND_API_KEY?.trim();
  const from = process.env.RESEND_FROM_EMAIL?.trim();
  if (!key || !from || (process.env.NODE_ENV === 'production' && /@resend\.dev\b/i.test(from))) {
    throw new Error('Staff email delivery is not configured.');
  }
  const { data, error } = await new Resend(key).emails.send({
    from: hotelSender(from, details.hotelName),
    to: [email],
    ...buildStaffPasswordReset(resetUrl, details),
  });
  if (error || !data?.id) throw new Error('Password reset email was not accepted.');
  console.info('Staff password reset accepted by Resend', { emailId: data.id });
}
