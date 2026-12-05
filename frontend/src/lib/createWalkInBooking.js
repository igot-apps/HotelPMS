// A saved reservation remains a success even if its separate initial payment fails.
// The optional confirmation SMS goes out last (so it shows the payment) and never fails the booking.
export async function createWalkInBooking(payload, { createReservation, recordPayment, sendConfirmationSms }) {
  const response = await createReservation(payload);
  const reservation = response.data.data;
  let paymentError = null;
  if (payload.initialPayment > 0.01) {
    try {
      await recordPayment({
        reservationId: reservation.reservationId,
        amount: Number(payload.initialPayment),
        paymentMethod: payload.paymentMethod,
        propertyId: payload.propertyId,
        gatewayReference: payload.gatewayReference || null,
        notes: 'Initial payment for reservation',
      });
    } catch (error) {
      paymentError = error;
    }
  }
  let smsResult = null;
  if (payload.sendSmsConfirmation && sendConfirmationSms) {
    try {
      const sms = await sendConfirmationSms(reservation.reservationId);
      smsResult = { ok: true, recipient: sms.data?.data?.recipient };
    } catch (error) {
      smsResult = { ok: false, message: error.response?.data?.message || 'The confirmation SMS could not be sent.' };
    }
  }
  return { response, reservation, paymentError, smsResult };
}
