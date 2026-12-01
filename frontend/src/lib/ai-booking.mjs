// Pure helpers for the hotel assistant's booking steps. The server stays the authority for
// availability, totals and payment; these only shape what the chat shows and remembers.

const DRAFT_TTL_MS = 2 * 60 * 60 * 1000;
const dateOnly = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

export const chatDraftKey = propertyCode => `ai-chat-draft:${propertyCode}`;

/** The signed-in guest's id from the stored guest profile (older sessions call it platformGuestId). */
export function signedInGuestId(guestInfo, token) {
  if (!token || !guestInfo) return null;
  const id = guestInfo.guestId ?? guestInfo.platformGuestId;
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/**
 * What the chat keeps between pages (sign-in, checkout and back) for this browser tab only.
 * Only the conversation, dates, the room the guest picked and the prepared booking's id and
 * server total are kept: no tokens or personal details.
 */
export function chatDraft({ history, dates, selected, prepared, resume = false }, now = Date.now()) {
  return {
    savedAt: now,
    resume: Boolean(resume),
    history: (Array.isArray(history) ? history : []).slice(-12).filter(item => item && ['user', 'assistant'].includes(item.role) && typeof item.content === 'string')
      .map(item => ({ role: item.role, content: item.content.slice(0, 1600) })),
    dates: { checkIn: dateOnly(dates?.checkIn) ? dates.checkIn : '', checkOut: dateOnly(dates?.checkOut) ? dates.checkOut : '' },
    selected: selected && Number.isSafeInteger(selected.id) ? { id: selected.id, name: String(selected.name || '').slice(0, 120), maxOccupancy: selected.maxOccupancy ?? null,
      nightlyGhs: Number(selected.nightlyGhs), estimatedTotalGhs: selected.estimatedTotalGhs == null ? null : Number(selected.estimatedTotalGhs), available: Number(selected.available) || 0 } : null,
    prepared: prepared && uuid(prepared.reservationId) ? { reservationId: prepared.reservationId, confirmationCode: String(prepared.confirmationCode || ''), totalAmount: Number(prepared.totalAmount),
      estimatedTotalGhs: prepared.estimatedTotalGhs == null ? null : Number(prepared.estimatedTotalGhs), roomName: String(prepared.roomName || ''), roomTypeId: prepared.roomTypeId,
      checkIn: prepared.checkIn, checkOut: prepared.checkOut, checkout: prepared.checkout } : null,
  };
}

export function saveChatDraft(storage, propertyCode, state, now = Date.now()) {
  try { storage.setItem(chatDraftKey(propertyCode), JSON.stringify(chatDraft(state, now))); return true; } catch { return false; }
}

/** Returns a saved draft that is recent and well formed, else null. */
export function loadChatDraft(storage, propertyCode, now = Date.now()) {
  let draft;
  try { draft = JSON.parse(storage.getItem(chatDraftKey(propertyCode)) || 'null'); } catch { return null; }
  if (!draft || typeof draft.savedAt !== 'number' || now - draft.savedAt > DRAFT_TTL_MS || now < draft.savedAt - 60000) return null;
  return chatDraft(draft, draft.savedAt);
}

/** If the guest names one of the listed rooms ("I want the Standard room"), the room to review. */
export function matchRequestedRoom(message, options) {
  if (typeof message !== 'string' || !Array.isArray(options)) return null;
  const text = message.toLowerCase();
  const matches = options.filter(room => Number(room.available) > 0 && room.name && text.includes(String(room.name).toLowerCase()));
  // The longest name wins so "Deluxe Double" is not mistaken for "Deluxe".
  return matches.sort((a, b) => String(b.name).length - String(a.name).length)[0] || null;
}

/**
 * Guidance for a booking from the existing payment-status service. Only `status` from that
 * service decides paid/pending/released; nothing here marks a booking paid.
 */
export function paymentGuidance(result) {
  const status = result?.status;
  if (status === 'paid') return { tone: 'success', title: 'Payment confirmed', text: 'The hotel has received your payment and your booking is confirmed. You can see it in My Reservations.', canPay: false, canCheck: false, final: true };
  if (status === 'released') return { tone: 'danger', title: 'Booking expired', text: Number(result.amountPaid) > 0
    ? 'This booking was released after its hold ended. Your payment is recorded and the hotel will review it. Do not pay again.'
    : 'The 10-minute hold ended before payment was received, so the room was released. Do not pay for this booking. Ask me to check availability again.', canPay: false, canCheck: false, final: true };
  if (status === 'pending') return { tone: 'warning', title: 'Payment pending', text: 'A payment prompt is waiting on your phone. Approve it with your mobile money PIN, then check the status. Do not pay again if you were charged.', canPay: false, canCheck: true, final: false };
  if (status === 'otp_required') return { tone: 'warning', title: 'SMS code needed', text: 'No payment has been taken yet. Continue payment to enter the SMS code, or start again.', canPay: true, canCheck: true, final: false };
  if (status === 'unknown') return { tone: 'warning', title: 'Status not confirmed yet', text: 'We could not confirm the payment yet. Check again before paying, and do not pay twice if you were charged.', canPay: false, canCheck: true, final: false };
  if (status === 'retryable') return { tone: 'warning', title: 'Payment not started', text: 'The payment prompt was not sent. You can try again; the same payment reference is reused.', canPay: true, canCheck: true, final: false };
  if (status === 'unpaid') return { tone: result?.providerStatus === 'failed' ? 'danger' : 'info', title: result?.providerStatus === 'failed' ? 'Payment failed' : 'Awaiting payment',
    text: result?.providerStatus === 'failed' ? 'The last payment did not go through and nothing was received. You can try again while the room is held.' : 'No payment has been received yet. Pay now to confirm the booking while the room is held.', canPay: true, canCheck: true, final: false };
  return { tone: 'info', title: 'Payment status', text: 'Check payment status in My Reservations.', canPay: false, canCheck: true, final: false };
}
