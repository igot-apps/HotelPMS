// The Bookings page tabs. Server views (departing, arriving, staying…) decide what each one shows.
export const TABS = [['today', 'Today'], ['upcoming', 'Upcoming'], ['inhouse', 'In house'], ['past', 'Past'], ['all', 'All']];
export const TODAY_GROUPS = [
  ['departing', 'Departing', 'No one is left to check out today.'],
  ['arriving', 'Arriving', 'No one is left to check in today.'],
  ['staying', 'In house', 'No other guests are staying.'],
];
export const LIVE_TABS = ['today', 'upcoming', 'inhouse'];
const CLOSED = ['Completed', 'Cancelled', 'Expired', 'NoShow'];

// A link carrying a search, status, dates or a booking (dashboard, guests, reports) opens over every booking.
export function tabFromParams(params) {
  const view = params.get('view');
  if (TABS.some(([key]) => key === view)) return view;
  return ['search', 'status', 'fromDate', 'toDate', 'open'].some((key) => params.get(key)) ? 'all' : 'today';
}

// Status and date filters look beyond one tab, so they open All. Past keeps filters that make sense there.
export const tabForStatus = (tab, status) => (status === 'all' || (tab === 'past' && CLOSED.includes(status)) ? tab : 'all');
export const tabForDates = (tab) => (tab === 'past' ? 'past' : 'all');

const DEFAULT_SORT = { today: 'Most urgent', upcoming: 'Soonest check-in', inhouse: 'Soonest checkout', past: 'Recently ended', all: 'Newest booked' };
export function sortOptions(tab) {
  const latest = ['past', 'all'].includes(tab);
  return [
    ['', DEFAULT_SORT[tab]],
    tab !== 'upcoming' && ['arrival', latest ? 'Latest check-in' : 'Check-in date'],
    tab !== 'inhouse' && ['departure', latest ? 'Latest checkout' : 'Checkout date'],
    tab !== 'all' && ['booked', 'Newest booked'],
  ].filter(Boolean);
}

// Stay dates are hotel calendar days stored as midnight UTC, so they never shift with the computer's time zone.
export function stayDates(checkIn, checkOut, today) {
  const year = String(today || new Date().toISOString()).slice(0, 4);
  const show = (value) => {
    const date = new Date(value);
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC', ...(String(date.getUTCFullYear()) !== year ? { year: 'numeric' } : {}) });
  };
  const nights = Math.round((Date.parse(String(checkOut).slice(0, 10)) - Date.parse(String(checkIn).slice(0, 10))) / 86400000);
  return { checkIn: show(checkIn), checkOut: show(checkOut), nights: `${nights} ${nights === 1 ? 'night' : 'nights'}` };
}
