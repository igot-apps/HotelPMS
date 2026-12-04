import { Minus, Plus } from 'lucide-react';
import { addDays } from '../../lib/period';
import { countNights } from '../ui/StayNights';

// Quick "− 3 nights +" control for guests: changes the departure date one night at a time, so guests
// can think in nights instead of opening the calendar. The date inputs still work as before.
const MAX_NIGHTS = 365;
const stepButton = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#0c2a21]/15 bg-white text-[var(--ink)] transition hover:border-emerald-600 hover:text-[var(--leaf)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/30 disabled:cursor-not-allowed disabled:opacity-40';

export default function NightsStepper({ checkIn, checkOut, onChange, className = '' }) {
  const validCheckIn = /^\d{4}-\d{2}-\d{2}$/.test(checkIn || '');
  const nights = countNights(checkIn, checkOut);
  const setNights = (next) => onChange(addDays(checkIn, Math.min(MAX_NIGHTS, Math.max(1, next))));

  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <span className="lp-mono text-[11px] font-semibold uppercase text-[var(--ink-soft)]">Nights</span>
      <div role="group" aria-label="Number of nights" className="flex items-center gap-2">
        <button type="button" className={stepButton} onClick={() => setNights(nights - 1)} disabled={!validCheckIn || nights <= 1} aria-label="One night less"><Minus size={16} /></button>
        <span className="min-w-[5.5rem] text-center font-semibold text-[var(--ink)]" aria-live="polite">{nights ? `${nights} night${nights === 1 ? '' : 's'}` : '—'}</span>
        <button type="button" className={stepButton} onClick={() => setNights(nights + 1)} disabled={!validCheckIn || nights >= MAX_NIGHTS} aria-label="One night more"><Plus size={16} /></button>
      </div>
    </div>
  );
}
