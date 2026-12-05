import api from '../lib/axios';

const quiet = { skipErrorToast: true }; // pages show their own errors
export const fetchWallet = (entryPage = 1) => api.get('/payouts/wallet', { ...quiet, params: { entryPage } }).then((r) => r.data.data);
export const checkPayoutNumber = (data) => api.post('/payouts/check-number', data, quiet).then((r) => r.data.data);
export const savePayoutAccount = (data) => api.post('/payouts/account', data, quiet).then((r) => r.data.data);
export const requestWithdrawal = (data) => api.post('/payouts/withdraw', data, quiet).then((r) => r.data.data);

export const fetchPayoutOverview = () => api.get('/platform/payouts', quiet).then((r) => r.data.data);
export const setPayoutsPaused = (paused) => api.put('/platform/payouts/paused', { paused }, quiet).then((r) => r.data.data);
export const fetchPaymentMode = () => api.get('/platform/payouts/mode', quiet).then((r) => r.data.data);
export const setPaymentMode = (data) => api.put('/platform/payouts/mode', data, quiet).then((r) => r.data.data);
export const setLivePayouts = (data) => api.put('/platform/payouts/live', data, quiet).then((r) => r.data.data);
export const adjustHotelWallet = (data) => api.post('/platform/payouts/adjustments', data, quiet).then((r) => r.data.data);
export const checkWithdrawal = (id) => api.post(`/platform/payouts/${id}/check`, {}, quiet).then((r) => r.data.data);
export const resendWithdrawal = (id) => api.post(`/platform/payouts/${id}/resend`, {}, quiet).then((r) => r.data.data);
