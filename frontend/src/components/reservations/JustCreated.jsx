import { Link } from 'react-router-dom';
import { CheckCircle2, X } from 'lucide-react';
import { stayDates } from '../../lib/bookingViews';

// Bookings this staff member just made, pinned above the Bookings list for the rest of the
// session, so a new booking is never "lost" in a tab sorted by arrival date.
const MAX_SHOWN = 3;
const keyFor = (user) => `just-created:${user?.userId}:${user?.propertyId}`;

export function loadJustCreated(user) {
  try { const saved = JSON.parse(sessionStorage.getItem(keyFor(user)) || '[]'); return Array.isArray(saved) ? saved.slice(0, MAX_SHOWN) : []; } catch { return []; }
}

function save(user, list) {
  try { sessionStorage.setItem(keyFor(user), JSON.stringify(list.slice(0, MAX_SHOWN))); } catch { /* private window: the strip still shows until reload */ }
}

export function rememberJustCreated(user, list, reservation) {
  if (!reservation?.reservationId) return list;
  const item = {
    id: reservation.reservationId,
    code: reservation.confirmationCode || `#${reservation.reservationId.slice(0, 8).toUpperCase()}`,
    guest: reservation.guestNameSnapshot || reservation.propertyGuest?.fullName || reservation.platformGuest?.fullName || '',
    checkIn: String(reservation.checkInDate || '').slice(0, 10),
    checkOut: String(reservation.checkOutDate || '').slice(0, 10),
  };
  const next = [item, ...list.filter((entry) => entry.id !== item.id)].slice(0, MAX_SHOWN);
  save(user, next);
  return next;
}

export function forgetJustCreated(user, list, id) {
  const next = list.filter((entry) => entry.id !== id);
  save(user, next);
  return next;
}

export default function JustCreated({ items, today, onDismiss }) {
  if (!items.length) return null;
  return (
    <section aria-label="Bookings you just created" className="space-y-2">
      {items.map((item) => {
        const dates = item.checkIn && item.checkOut ? stayDates(item.checkIn, item.checkOut, today) : null;
        const where = !item.checkIn || !today ? '' : item.checkIn <= today ? 'Today' : 'Upcoming';
        return (
          <div key={item.id} className="flex items-center gap-3 rounded-xl border border-success-200 bg-success-50 p-3">
            <CheckCircle2 size={20} className="shrink-0 text-success-600" />
            <p className="min-w-0 flex-1 text-sm text-text">
              <span className="font-semibold">Just created: {item.code}</span>
              <span className="text-text-muted">{item.guest ? ` · ${item.guest}` : ''}{dates ? ` · ${dates.checkIn} → ${dates.checkOut}` : ''}{where ? ` · ${where}` : ''}</span>
            </p>
            <Link to={`/bookings/${item.id}`} className="inline-flex min-h-11 shrink-0 items-center rounded-lg border border-border bg-surface px-3 text-sm font-semibold text-primary-700 hover:bg-secondary-50 sm:min-h-9">Open</Link>
            <button type="button" onClick={() => onDismiss(item.id)} aria-label={`Hide ${item.code} from this list`} className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-text-muted hover:bg-secondary-100 sm:min-h-9 sm:min-w-9"><X size={16} /></button>
          </div>
        );
      })}
    </section>
  );
}
