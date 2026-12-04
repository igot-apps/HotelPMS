import api from '../lib/axios';

// Manager assistant (read-only). The hotel always comes from the signed-in session on the server.
export const getManagerAssistantStatus = () => api.get('/ai/manager/status', { skipErrorToast: true });
export const askManagerAssistant = (message, history) => api.post('/ai/manager', { message, history }, { skipErrorToast: true, timeout: 150000 });
