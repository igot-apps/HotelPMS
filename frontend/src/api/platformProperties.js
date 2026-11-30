import api from '../lib/axios';

export const getPlatformProperties = (params = {}) => api.get('/platform/properties', { params });
export const createPlatformProperty = (data) => api.post('/platform/properties', data);
export const updatePlatformProperty = (id, data) => api.put(`/platform/properties/${id}`, data);
export const getWebsiteDomains = (id) => api.get(`/platform/properties/${id}/website-domains`);
export const addWebsiteDomain = (id, hostname) => api.post(`/platform/properties/${id}/website-domains`, { hostname });
export const checkWebsiteDomain = (id, domainId) => api.post(`/platform/properties/${id}/website-domains/${domainId}/check`);
export const setWebsiteDomainActive = (id, domainId, isActive) => api.patch(`/platform/properties/${id}/website-domains/${domainId}`, { isActive });
export const setWebsiteDomainAutoActivate = (id, domainId, autoActivate) => api.patch(`/platform/properties/${id}/website-domains/${domainId}`, { autoActivate });
export const removeWebsiteDomain = (id, domainId) => api.delete(`/platform/properties/${id}/website-domains/${domainId}`);
export const getFreeAccess = (id) => api.get(`/platform/properties/${id}/free-access`);
export const grantFreeAccess = (id, data) => api.post(`/platform/properties/${id}/free-access`, data);
export const deactivatePlatformProperty = (id) => api.delete(`/platform/properties/${id}`);
export const permanentlyDeletePlatformProperty = ({ id, confirmationCode }) =>
  api.delete(`/platform/properties/${id}/permanent`, { data: { confirmationCode } });
export const resetPlatformPropertyData = ({ id, confirmationCode, password }) =>
  api.post(`/platform/properties/${id}/reset-data`, { confirmationCode, password });
export const reactivatePlatformProperty = (id) => api.post(`/platform/properties/${id}/reactivate`);
export const getPropertySubscription = (id) => api.get(`/platform/properties/${id}/subscription`);
export const setSubscriptionOverride = (id, data) => api.put(`/platform/properties/${id}/subscription-override`, data);
export const getSubscriptionSettings = () => api.get('/platform/subscription-settings');
export const saveSubscriptionSettings = (data) => api.put('/platform/subscription-settings', data);
