import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { LogIn } from 'lucide-react';
import api from '../../lib/axios';
import { useAuthStore } from '../../store/authStore';

// Header reminder: guests due today (after check-in time) or earlier who are still not checked in.
// Shown only when there is something to do; each row opens the check-in for that room.
export default function ArrivalsDueButton() {
  const user = useAuthStore((state) => state.user);
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const due = useQuery({
    queryKey: ['arrivalsDue', user?.propertyId, user?.userId],
    enabled: ['Manager', 'Receptionist'].includes(user?.role) && Boolean(user?.propertyId),
    queryFn: async () => (await api.get('/dashboard/arrivals-due', { skipErrorToast: true })).data.data,
    refetchInterval: 60000, staleTime: 20000, retry: false,
  });

  useEffect(() => { setOpen(false); }, [location.pathname, location.search]);
  useEffect(() => {
    if (!open) return undefined;
    const outside = (event) => { if (box.current && !box.current.contains(event.target)) setOpen(false); };
    const escape = (event) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('mousedown', outside); document.removeEventListener('keydown', escape); };
  }, [open]);

  const data = due.data;
  if (!data?.count) return null;
  const label = `${data.count} to check in`;

  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-haspopup="true" aria-label={`${label}: guests due who are not checked in yet`}
        className={`relative flex min-h-11 items-center justify-center gap-1.5 rounded-lg border px-2.5 text-sm font-semibold ${data.overdue ? 'border-warning-200 bg-warning-50 text-warning-700' : 'border-border text-primary-700'} hover:bg-secondary-50`}>
        <LogIn size={19} />
        <span className="hidden sm:inline">To check in</span>
        <span className="rounded-full bg-primary-100 px-1.5 text-xs font-bold text-primary-900">{data.count > 99 ? '99+' : data.count}</span>
      </button>
      {open && (
        <div className="absolute right-0 top-full z-50 mt-2 w-[min(20rem,calc(100vw-2rem))] rounded-xl border border-border bg-surface p-2 shadow-lg">
          <p className="px-2 pb-1 pt-1 text-xs text-text-muted">Due {data.overdue ? 'today or earlier' : 'today'} and not checked in. Check-in time {data.checkInTime}. Bookings never checked in expire automatically.</p>
          <ul className="max-h-80 overflow-y-auto">
            {data.bookings.map((booking) => {
              const room = booking.rooms.length === 1 ? booking.rooms[0] : null;
              const to = room ? `/bookings/${booking.reservationId}?do=checkin&stay=${room.reservationRoomId}` : `/bookings/${booking.reservationId}`;
              return (
                <li key={booking.reservationId}>
                  <Link to={to} className="flex min-h-11 items-center justify-between gap-3 rounded-lg px-2 py-2 text-sm hover:bg-secondary-50">
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-text">{booking.guestName}</span>
                      <span className="block truncate text-xs text-text-muted">{booking.confirmationCode} · {booking.rooms.map((r) => (r.roomNumber ? `Room ${r.roomNumber}` : 'Room not set')).join(', ')}</span>
                    </span>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${booking.overdue ? 'bg-warning-50 text-warning-700' : 'bg-primary-50 text-primary-700'}`}>{booking.overdue ? 'Overdue' : 'Check in'}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
