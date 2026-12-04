import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import ReasonSelect from './ReasonSelect';

// Cancel a booking with a reason (the reason is kept in the activity log).
export default function CancelBookingDialog({ code, paid, busy = false, onConfirm, onClose }) {
  const [reason, setReason] = useState('');
  const valid = reason.trim().length >= 5;
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="cancel-title" className="mobile-dialog-overlay fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => !busy && onClose()}>
      <form onSubmit={(event) => { event.preventDefault(); if (valid) onConfirm(reason.trim()); }} className="w-full max-w-md rounded-xl bg-surface p-5 shadow-xl" onClick={(event) => event.stopPropagation()}>
        <h2 id="cancel-title" className="text-lg font-bold text-text">Cancel booking?</h2>
        <p className="mt-2 text-sm text-text-muted">This will cancel booking {code}. Money already paid follows the hotel&apos;s refund policy.</p>
        <div className="mt-4"><ReasonSelect action="cancel" context={{ paid }} value={reason} onChange={setReason} disabled={busy} className="mt-1 min-h-11 w-full rounded-lg border border-border bg-background p-2 text-base text-text sm:text-sm" /></div>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" disabled={busy} onClick={onClose} className="min-h-11 rounded-lg border border-border px-4 text-sm font-semibold text-text hover:bg-secondary-50 disabled:opacity-50">Keep booking</button>
          <button disabled={busy || !valid} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-danger-600 px-4 text-sm font-semibold text-white hover:bg-danger-700 disabled:opacity-50">
            {busy && <Loader2 size={16} className="animate-spin" />} Cancel booking
          </button>
        </div>
      </form>
    </div>
  );
}
