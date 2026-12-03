// Payment API module
import api from '../lib/axios';
import { getReservations } from './reservations'; // Reusing reservations API for the dropdown

// Fetch payments with pagination
export const getPayments = (params = {}) => {
  // 🌟 CRITICAL: Force propertyId 1 (OB-hotel) so we NEVER miss its payments
  return api.get('/payments', { 
    params: { ...params, propertyId: 1 } 
  });
};

// Fetch payment statistics (Total revenue, breakdown by method)
export const getPaymentStats = () => {
  return api.get('/payments/stats'); // ✅ Fixed to match backend route
};

// Record a new payment
// A possible double entry or an amount above the balance is asked about once, on every screen that takes money.
const NEEDS_YES = { DUPLICATE_PAYMENT: 'duplicateConfirmed', OVERPAYMENT: 'overpaymentConfirmed' };
export const recordPayment = async (data) => {
  let body = data;
  for (;;) {
    try { return await api.post('/payments', body, { skipErrorToast: true }); }
    catch (error) {
      const reply = error.response?.data;
      const flag = NEEDS_YES[reply?.code];
      if (!flag || body[flag] || !window.confirm(`${reply.message}\n\nRecord this payment anyway?`)) throw error;
      body = { ...body, [flag]: true };
    }
  }
};

// Refund a payment (Soft delete)
export const refundPayment = (id) => {
  return api.delete(`/payments/${id}`);
};

// Helper to get active reservations for the payment dropdown
export const getActiveReservationsForPayment = (propertyId) => {
  return getReservations({ propertyId, limit: 50 });
};