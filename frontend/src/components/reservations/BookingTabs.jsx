import { TABS, TODAY_GROUPS } from '../../lib/bookingViews';

// The tabs of the Bookings page, and Today's three counters.
export default function BookingTabs({ tab, counts, onChange }) {
  const numbers = counts && { today: counts.departing + counts.arriving + counts.staying, upcoming: counts.upcoming, inhouse: counts.inhouse };
  return (
    <div className="-mx-1 overflow-x-auto px-1">
      <div className="flex min-w-max border-b sm:gap-1 border-border" role="group" aria-label="Booking views">
        {TABS.map(([key, label]) => (
          <button key={key} type="button" aria-pressed={tab === key} onClick={() => onChange(key)}
            className={`inline-flex min-h-11 items-center gap-1 whitespace-nowrap border-b-2 px-2 text-xs font-semibold sm:gap-1.5 sm:px-3 sm:text-sm ${tab === key ? 'border-primary-600 text-primary-700' : 'border-transparent text-text-muted hover:text-text'}`}>
            {label}
            {numbers?.[key] !== undefined && <span className={`rounded-full px-1.5 py-0.5 text-xs sm:px-2 ${tab === key ? 'bg-primary-50 text-primary-700' : 'bg-secondary-100 text-secondary-700'}`}>{numbers[key]}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

export function TodayCounters({ counts }) {
  return (
    <div className="grid grid-cols-3 gap-2 sm:gap-3">
      {TODAY_GROUPS.map(([key, label]) => (
        <button key={key} type="button" onClick={() => document.getElementById(`bookings-${key}`)?.scrollIntoView({ block: 'start' })} className="card min-h-11 min-w-0 p-3 text-left hover:bg-secondary-50 sm:p-4">
          <strong className="block text-2xl text-text">{counts ? counts[key] : '–'}</strong>
          <span className="text-xs font-medium text-text-muted sm:text-sm">{label}</span>
        </button>
      ))}
    </div>
  );
}
