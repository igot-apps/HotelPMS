import api from '../lib/axios';

// Optional SMS check of a guest's phone number from the staff booking form.
export const sendPhoneCode = (phone) => api.post('/phone-verification/send', { phone });
export const verifyPhoneCode = (challengeId, code) => api.post('/phone-verification/verify', { challengeId, code });
