import api from '../lib/axios';

export const getReservations = (params = {}) => {
  return api.get('/reservations', { params });
};

// How many bookings are on each tab of the Bookings page.
export const getBookingViewCounts = () => api.get('/reservations/view-counts');

export const createReservation = (data) => {
  return api.post('/reservations', data);
};

export const checkInReservation = (id) => {
  return api.post(`/reservations/${id}/check-in`);
};

export const checkOutReservation = (id) => {
  return api.post(`/reservations/${id}/check-out`);
};

export const cancelReservation = (id, reason) => {
  return api.delete(`/reservations/${id}`, { data: { reason } });
};

export const refundReservation = (id) => {
  return api.post(`/reservations/${id}/refund`);
};

// Get full details of a single reservation
export const getReservationById = (id) => {
  return api.get(`/reservations/${id}`);
};

// Get financial and stay stats for a specific reservation
export const getReservationStats = (id) => {
  return api.get(`/reservations/${id}/stats`);
};

// Update reservation details (e.g., notes, source)
export const updateReservation = (id, data) => {
  return api.put(`/reservations/${id}`, data);
};

// Get reservations overlapping a specific date range (For Calendar)
export const getReservationsByDateRange = (fromDate, toDate, propertyId) => {
  return api.get('/reservations/date-range', { params: { fromDate, toDate, propertyId } });
};

   export const updateReservationRoomStatus = (reservationRoomId, data, config) =>
     api.patch(`/reservations/rooms/${reservationRoomId}/status`, data, config);

   export const extendReservationRoom = (reservationRoomId, newCheckOutDate, reason) => 
  api.patch(`/reservations/rooms/${reservationRoomId}/extend`, { newCheckOutDate, reason });

   export const updateOccupantName = (reservationRoomId, occupantName, occupantPhone, duplicateOccupantConfirmation, sameOccupantReason) =>
  api.patch(`/reservations/rooms/${reservationRoomId}/occupant`, { occupantName, occupantPhone, duplicateOccupantConfirmation, ...(sameOccupantReason ? { sameOccupantReason } : {}) });

export const updateGuestPresence = (reservationRoomId, action, expectedReturnAt) =>
  api.patch(`/reservations/rooms/${reservationRoomId}/presence`, { action, expectedReturnAt });

   // Whole booking (no stayIds) or only the selected rooms (stayIds); reason is optional.

// Records a receipt print (or reprint) on the server with the figures as printed. Returns the copy number.
export const recordReceiptPrint = (id, format) => api.post(`/reservations/${id}/receipts`, { format }, { skipErrorToast: true, timeout: 5000 });
