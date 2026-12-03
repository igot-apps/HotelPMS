import useHotelDate from '../../lib/useHotelDate';
import { useEffect } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { AlertCircle, CalendarDays, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import { getReservations } from '../../api/reservations';
import EmptyState from '../ui/EmptyState';
import { Skeleton, SkeletonTableRows } from '../ui/Skeleton';
import BookingCard from './BookingCard';
import BookingRow from './BookingRow';

const HEADINGS = [['ID / Booking contact'], ['Room(s)'], ['Dates'], ['Status'], ['Payment', 'text-right'], ['Actions', 'text-right']];

// One page of bookings for one view: cards on a phone, a table on a computer.
export default function BookingList({ propertyId, filters, page, limit, onPage, onLimit, live, today, highlightedId, canRefund, onCancel, onTotal, emptyText, emptyAction, compact = false }) {
  const hotelDate = useHotelDate(propertyId); // server date only; nights left are hidden while it is unknown
  const { data, isLoading, isFetching, isPlaceholderData, isError, error, refetch } = useQuery({
    queryKey: ['reservations', propertyId, filters, page, limit],
    queryFn: () => getReservations({ ...filters, page, limit }).then((res) => res.data),
    placeholderData: keepPreviousData,
    enabled: !!propertyId,
    refetchInterval: live ? 15000 : false, // pauses by itself while the browser tab is hidden
  });
  const reservations = data?.data || [];
  const total = data?.pagination?.total || 0;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const shownPage = data?.pagination?.page || page;

  // The server shows the last page when the list got shorter; keep the page number in step.
  useEffect(() => {
    if (data && !isPlaceholderData && shownPage !== page) onPage(shownPage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, isPlaceholderData, shownPage, page]);
  useEffect(() => {
    if (data && !isPlaceholderData) onTotal?.(total);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, isPlaceholderData, total]);

  if (isError && (!data || isPlaceholderData)) {
    return (
      <div className="card p-8 text-center">
        <AlertCircle size={28} className="mx-auto mb-2 text-danger-600" />
        <p className="font-semibold text-text">Couldn't load bookings</p>
        <p className="mt-1 text-sm text-text-muted">{error?.response?.data?.message || error?.message || 'Something went wrong'}</p>
        <button onClick={() => refetch()} className="btn-primary mt-4">Try again</button>
      </div>
    );
  }
  if (!isLoading && reservations.length === 0) {
    return compact
      ? <p className="rounded-xl border border-dashed border-border p-4 text-sm text-text-muted">{emptyText}</p>
      : <EmptyState icon={CalendarDays} title="No bookings found" className="card" action={emptyAction}>{emptyText}</EmptyState>;
  }

  const rowProps = (res) => ({ res, today, hotelDate, canRefund, onCancel, highlighted: highlightedId === res.reservationId });
  const dim = isPlaceholderData ? 'opacity-60 pointer-events-none' : '';
  const arrow = 'min-h-10 items-center gap-1 rounded-lg border border-border bg-surface px-3 text-sm font-semibold text-text hover:bg-secondary-50 disabled:cursor-not-allowed disabled:opacity-40';
  return (
    <div className="space-y-3">
      <div className={`space-y-3 md:hidden ${dim}`}>
        {isLoading ? [0, 1, 2].map((item) => <Skeleton key={item} className="h-48 rounded-xl" />) : reservations.map((res) => <BookingCard key={res.reservationId} {...rowProps(res)} />)}
      </div>
      <div className="hidden overflow-hidden rounded-xl border border-border bg-surface shadow-sm md:block">
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="border-b border-border bg-secondary-50/50">
              <tr>{HEADINGS.map(([label, align = '']) => <th key={label} className={`px-4 py-3 text-xs font-semibold uppercase tracking-wider text-text-muted ${align}`}>{label}</th>)}</tr>
            </thead>
            <tbody className={dim}>
              {isLoading ? <SkeletonTableRows colSpan="6" cols={5} label="Loading bookings…" /> : reservations.map((res) => <BookingRow key={res.reservationId} {...rowProps(res)} />)}
            </tbody>
          </table>
        </div>
      </div>
      {(!compact || totalPages > 1) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-3 py-3">
          <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-sm text-text-muted">
            <span>Showing {total ? (shownPage - 1) * limit + 1 : 0}–{Math.min(shownPage * limit, total)} of {total}
              {isFetching && !isLoading && <Loader2 className="ml-2 inline-block animate-spin align-[-2px]" size={13} aria-label="Refreshing" />}</span>
            {onLimit && (
              <select aria-label="Bookings per page" value={limit} onChange={(e) => onLimit(e.target.value)} className="rounded-lg border border-border bg-surface px-2 py-1 text-sm text-text outline-none focus:ring-2 focus:ring-primary-500/20">
                {[10, 25, 50, 100].map((size) => <option key={size} value={size}>{size} per page</option>)}
              </select>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => onPage(1)} disabled={shownPage === 1 || isPlaceholderData} className={`hidden sm:inline-flex ${arrow}`}>First</button>
            <button onClick={() => onPage(shownPage - 1)} disabled={shownPage === 1 || isPlaceholderData} className={`inline-flex ${arrow}`}><ChevronLeft size={16} /> Prev</button>
            <span className="whitespace-nowrap text-xs font-semibold text-text-muted">{shownPage} / {totalPages}</span>
            <button onClick={() => onPage(shownPage + 1)} disabled={shownPage >= totalPages || isPlaceholderData} className={`inline-flex ${arrow}`}>Next <ChevronRight size={16} /></button>
            <button onClick={() => onPage(totalPages)} disabled={shownPage >= totalPages || isPlaceholderData} className={`hidden sm:inline-flex ${arrow}`}>Last</button>
          </div>
        </div>
      )}
    </div>
  );
}
