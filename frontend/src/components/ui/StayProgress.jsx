import { actualText, compactText, leavingText, nightsText, shortDay, stayProgress } from '../../lib/stayProgress';

function Bar({ progress, thin = false }) {
  return (
    <div role="progressbar" aria-label="Nights used" aria-valuemin={0} aria-valuemax={progress.booked} aria-valuenow={progress.consumed} aria-valuetext={compactText(progress)}
      className={`w-full overflow-hidden rounded-full bg-secondary-200 ${thin ? 'h-1.5' : 'h-2.5'}`}>
      <div className="h-full rounded-full bg-primary-600" style={{ width: `${(progress.consumed / progress.booked) * 100}%` }} />
    </div>
  );
}

// Booked, consumed and remaining nights for one room's stay (display only; see lib/stayProgress.js).
// `today` is the hotel's calendar day; while it is unknown only the total shows.
// variant: "full" (booking page), "thin" (room cards) or "compact" (one line of text).
export default function StayProgress({ stay, today, timeZone, bookingStatus, variant = 'full', className = '' }) {
  const progress = stayProgress(stay, { today, timeZone, bookingStatus });
  if (!progress) return null;
  const overstayed = progress.state === 'overstayed';
  const tone = overstayed ? 'font-semibold text-danger-700' : 'text-text-muted';

  if (variant === 'compact') return <p className={`text-sm ${tone} ${className}`}>{compactText(progress)}</p>;

  if (variant === 'thin') {
    const leaves = progress.state === 'inHouse' ? `leaves ${shortDay(stay.checkOutDate)}` : null;
    return (
      <div className={`space-y-1.5 ${className}`}>
        <p className={`text-xs ${overstayed ? 'font-semibold text-danger-700' : 'text-text'}`}>
          {progress.tonight ? `Night ${progress.tonight} of ${progress.booked} · ${leaves}` : compactText(progress)}
        </p>
        {progress.consumed !== null && <Bar progress={progress} thin />}
      </div>
    );
  }

  const notes = [
    progress.originalBooked && `Originally ${nightsText(progress.originalBooked)}`,
    progress.lateNights > 0 && `Arrived ${shortDay(progress.arrivedDay)}, ${nightsText(progress.lateNights)} late`,
  ].filter(Boolean);
  return (
    <div className={`text-sm ${className}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <p className={progress.state === 'closed' ? 'text-text-muted' : 'font-semibold text-text'}>
          {progress.state === 'left' ? actualText(progress) : `${nightsText(progress.booked)} booked`}
        </p>
        {progress.consumed !== null && <p className={tone}>{progress.tonight ? `Night ${progress.tonight} tonight` : leavingText(progress)}</p>}
      </div>
      {progress.consumed !== null && (
        <>
          <div className="my-1.5"><Bar progress={progress} /></div>
          <div className="flex flex-wrap justify-between gap-x-3 text-xs">
            <p className="font-semibold text-primary-700">{progress.consumed} consumed</p>
            <p className="text-text-muted">{progress.remaining} remaining</p>
          </div>
        </>
      )}
      {notes.length > 0 && <p className="mt-0.5 text-xs text-text-muted">{notes.join(' · ')}</p>}
    </div>
  );
}
