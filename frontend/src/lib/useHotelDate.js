import { useQuery } from '@tanstack/react-query';
import { getBookingViewCounts } from '../api/reservations';

// The hotel's calendar day (YYYY-MM-DD) from the server, for screens that don't know the hotel's time zone.
// Null when it is not known, or no longer trusted because the last request failed. Shares the Bookings tab counts.
export default function useHotelDate(propertyId) {
  const { data, isError, fetchStatus } = useQuery({
    queryKey: ['reservations', propertyId, 'view-counts'],
    queryFn: () => getBookingViewCounts().then((res) => res.data.data),
    enabled: !!propertyId,
    refetchInterval: 60000,
  });
  return isError || fetchStatus === 'paused' ? null : data?.date || null;
}
