import { useState } from 'react';
import { Loader2, Search, SlidersHorizontal, X, Clock } from 'lucide-react';
import { addDays } from '../../lib/period';
import { sortOptions, tabForDates, tabForStatus } from '../../lib/bookingViews';

const field = 'w-full min-w-0 rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-text focus:outline-none focus:ring-2 focus:ring-primary-500/20 md:py-2';
const label = 'mb-1 block text-xs font-semibold text-text-muted';

// Search, filters and sorting for the Bookings page. Everything lives in the web address.
export default function BookingFilters({ tab, shownTab, values, searchText, onSearchText, searchPending, today, onChange, onClear, hasActiveFilters }) {
  const [open, setOpen] = useState(false);
  const { status, dateType, fromDate, toDate, bookedBy, owing, sort } = values;
  const setDates = (dates) => onChange({ ...dates, view: tabForDates(tab) });
  const shortcuts = today ? [['Today', today, today], ['Tomorrow', addDays(today, 1), addDays(today, 1)], ['Next 7 days', addDays(today, 1), addDays(today, 7)]] : [];
  const options = sortOptions(shownTab);
  return (
    <div className="card space-y-3 p-3 sm:p-4">
      <div className="flex gap-2 sm:gap-3">
        <div className="relative min-w-0 flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" size={16} />
          <input type="text" aria-label="Search all bookings" placeholder="Search guest, phone, room or code" value={searchText} maxLength={100} onChange={(e) => onSearchText(e.target.value)}
            className="w-full rounded-lg border border-border bg-background py-2.5 pl-9 pr-9 text-sm text-text transition placeholder:text-text-muted focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/20 sm:py-2" />
          {searchPending && <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-text-muted" size={16} aria-label="Searching" />}
        </div>
        {shownTab !== 'all' && (
          <button type="button" aria-pressed={sort === 'booked'} onClick={() => onChange({ sort: sort === 'booked' ? '' : 'booked' })} title="Show the most recently made bookings first"
            className={`inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg border px-3 text-sm font-semibold sm:min-h-9 ${sort === 'booked' ? 'border-primary-600 bg-primary-50 text-primary-700' : 'border-border bg-background text-text hover:bg-secondary-50'}`}>
            <Clock size={16} /><span className="hidden sm:inline">Newest first</span><span className="sr-only sm:hidden">Newest first</span>
          </button>
        )}
        <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-border bg-background px-3 text-sm font-semibold text-text md:hidden">
          <SlidersHorizontal size={16} /> Filters
          {hasActiveFilters && <span className="h-2 w-2 rounded-full bg-primary-600" aria-label="Filters active" />}
        </button>
      </div>
      <div className={`${open ? 'grid' : 'hidden'} grid-cols-2 gap-3 border-t border-border pt-3 md:grid md:grid-cols-4`}>
        <div className="min-w-0">
          <label className={label} htmlFor="booking-status">Status</label>
          <select id="booking-status" value={status === 'NoShow' ? 'Expired' : status} onChange={(e) => onChange({ status: e.target.value, view: tabForStatus(tab, e.target.value) })} className={field}>
            <option value="all">All statuses</option>
            <option value="Pending">Awaiting payment</option>
            <option value="Confirmed">Confirmed</option>
            <option value="InHouse">In house</option>
            <option value="Completed">Checked out</option>
            <option value="Cancelled">Cancelled</option>
            <option value="Expired">Expired</option>
          </select>
        </div>
        <div className="min-w-0">
          <label className={label} htmlFor="booking-date-type">Dates</label>
          <select id="booking-date-type" value={dateType} onChange={(e) => onChange({ dateType: e.target.value === 'arriving' ? '' : e.target.value })} className={field}>
            <option value="arriving">Arriving</option>
            <option value="departing">Departing</option>
            <option value="staying">Staying</option>
          </select>
        </div>
        <div className="min-w-0">
          <label className={label} htmlFor="booking-from">From</label>
          <input id="booking-from" type="date" value={fromDate} onChange={(e) => setDates({ fromDate: e.target.value })} className={field} />
        </div>
        <div className="min-w-0">
          <label className={label} htmlFor="booking-to">To</label>
          <input id="booking-to" type="date" value={toDate} onChange={(e) => setDates({ toDate: e.target.value })} className={field} />
        </div>
        <div className="min-w-0">
          <label className={label} htmlFor="booking-source">Booked by</label>
          <select id="booking-source" value={bookedBy} onChange={(e) => onChange({ bookedBy: e.target.value })} className={field}>
            <option value="">Online and front desk</option>
            <option value="online">Online guest</option>
            <option value="desk">Front desk</option>
          </select>
        </div>
        <div className="min-w-0">
          <label className={label} htmlFor="booking-sort">Sort by</label>
          <select id="booking-sort" value={options.some(([key]) => key === sort) ? sort : ''} onChange={(e) => onChange({ sort: e.target.value })} className={field}>
            {options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
          </select>
        </div>
        <div className="col-span-2 flex flex-wrap items-end gap-2">
          {shortcuts.map(([text, from, to]) => (
            <button key={text} type="button" aria-pressed={fromDate === from && toDate === to} onClick={() => setDates({ fromDate: from, toDate: to })}
              className={`min-h-11 rounded-full border px-3 text-xs font-semibold md:min-h-9 ${fromDate === from && toDate === to ? 'border-primary-600 bg-primary-50 text-primary-700' : 'border-border text-text hover:bg-secondary-50'}`}>{text}</button>
          ))}
          <label className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-text md:min-h-9">
            <input type="checkbox" checked={owing} onChange={(e) => onChange({ owing: e.target.checked ? '1' : '' })} className="h-4 w-4 accent-primary-600" /> Balance owing
          </label>
        </div>
      </div>
      {hasActiveFilters && (
        <div className="flex justify-end">
          <button onClick={onClear} className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-danger-600 transition hover:text-danger-700"><X size={14} /> Clear filters</button>
        </div>
      )}
    </div>
  );
}
